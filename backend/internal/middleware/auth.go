package middleware

import (
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

const AuthCookieName = "bodygraph_token"

// Claims JWTのペイロード（型安全に管理）
type Claims struct {
	UserID uint `json:"user_id"`
	jwt.RegisteredClaims
}

func getJWTSecret() ([]byte, error) {
	secret := strings.TrimSpace(os.Getenv("JWT_SECRET"))
	if secret == "" {
		return nil, errors.New("JWT_SECRET is not set")
	}
	return []byte(secret), nil
}

func isProductionEnv() bool {
	return strings.EqualFold(strings.TrimSpace(os.Getenv("APP_ENV")), "production")
}

func shouldUseSecureCookie(c *gin.Context) bool {
	if isProductionEnv() {
		return true
	}
	if c.Request != nil && c.Request.TLS != nil {
		return true
	}
	return strings.EqualFold(strings.TrimSpace(c.GetHeader("X-Forwarded-Proto")), "https")
}

func extractToken(c *gin.Context) (tokenString string, fromCookie bool, err error) {
	if authHeader := strings.TrimSpace(c.GetHeader("Authorization")); authHeader != "" {
		fields := strings.Fields(authHeader)
		if len(fields) != 2 || !strings.EqualFold(fields[0], "Bearer") {
			return "", false, errors.New("無効な認証形式です")
		}
		return fields[1], false, nil
	}

	if cookieToken, cookieErr := c.Cookie(AuthCookieName); cookieErr == nil && strings.TrimSpace(cookieToken) != "" {
		return strings.TrimSpace(cookieToken), true, nil
	}

	return "", false, errors.New("認証が必要です")
}

func isSafeCookieRequestOrigin(c *gin.Context) bool {
	// 安全なメソッド（GET/HEAD/OPTIONS）は対象外
	switch c.Request.Method {
	case http.MethodGet, http.MethodHead, http.MethodOptions:
		return true
	}
	origin := strings.TrimSpace(c.GetHeader("Origin"))
	if origin == "" {
		// 非ブラウザ系や同一オリジン直叩きは許容
		return true
	}
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" {
		return false
	}
	host := strings.ToLower(u.Host)
	if strings.EqualFold(host, c.Request.Host) {
		return true
	}
	for _, raw := range strings.Split(os.Getenv("ALLOWED_ORIGINS"), ",") {
		au, aerr := url.Parse(strings.TrimSpace(raw))
		if aerr == nil && strings.EqualFold(au.Host, host) && au.Scheme == u.Scheme {
			return true
		}
	}
	return false
}

// AuthMiddleware Bearer トークン認証ミドルウェア
func AuthMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		secret, err := getJWTSecret()
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "authentication configuration error"})
			c.Abort()
			return
		}

		tokenString, fromCookie, err := extractToken(c)
		if err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
			c.Abort()
			return
		}

		if fromCookie && !isSafeCookieRequestOrigin(c) {
			c.JSON(http.StatusForbidden, gin.H{"error": "不正なオリジンからのリクエストです"})
			c.Abort()
			return
		}

		claims := &Claims{}
		// トークンの検証と、アルゴリズムの厳格なチェック（HMACの強制）
		token, err := jwt.ParseWithClaims(tokenString, claims, func(token *jwt.Token) (interface{}, error) {
			if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
				return nil, fmt.Errorf("unexpected signing method: %v", token.Header["alg"])
			}
			return secret, nil
		})
		if err != nil || !token.Valid {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "無効または期限切れのトークンです"})
			c.Abort()
			return
		}

		// userIDをコンテキストにセット
		c.Set("user_id", claims.UserID)
		c.Set("auth_via_cookie", fromCookie)
		c.Next()
	}
}

// GenerateToken JWTトークンを生成するヘルパー関数
func GenerateToken(userID uint) (string, error) {
	// 環境変数からシークレットキーを取得（設定されていない場合のフォールバックやエラーハンドリングも考慮）
	secret, err := getJWTSecret()
	if err != nil {
		// JWT_SECRETが空の場合はエラーを返す
		return "", err
	}

	now := time.Now()
	claims := &Claims{
		UserID: userID,
		RegisteredClaims: jwt.RegisteredClaims{
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(7 * 24 * time.Hour)),
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString(secret)
}

// SetAuthCookie 認証用Cookieを安全な属性で付与する
func SetAuthCookie(c *gin.Context, token string, maxAgeSec int) {
	domain := strings.TrimSpace(os.Getenv("COOKIE_DOMAIN"))
	secure := shouldUseSecureCookie(c)

	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(
		AuthCookieName,
		token,
		maxAgeSec,
		"/",
		domain,
		secure,
		true, // HttpOnly
	)
}

// ClearAuthCookie 認証用Cookieを失効させる
func ClearAuthCookie(c *gin.Context) {
	SetAuthCookie(c, "", -1)
}
