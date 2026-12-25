package handlers

import (
	"context"
	"crypto/rand"
	"fmt"
	"log"
	"math/big"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"body-graph/backend/internal/database"
	"body-graph/backend/internal/mailer"
	"body-graph/backend/internal/middleware"
	"body-graph/backend/internal/models"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm/clause"
)

const authCookieMaxAgeSec = 7 * 24 * 60 * 60

var (
	otpMailer     mailer.Sender
	otpMailerOnce sync.Once
	otpMailerErr  error

	googleProviderOnce sync.Once
	googleProvider     *oidc.Provider
	googleProviderErr  error

	appleProviderOnce sync.Once
	appleProvider     *oidc.Provider
	appleProviderErr  error
)

func getOTPMailer() (mailer.Sender, error) {
	otpMailerOnce.Do(func() {
		otpMailer, otpMailerErr = mailer.NewFromEnv()
	})
	return otpMailer, otpMailerErr
}

func getGoogleOIDCProvider(ctx context.Context) (*oidc.Provider, error) {
	googleProviderOnce.Do(func() {
		initCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
		defer cancel()
		googleProvider, googleProviderErr = oidc.NewProvider(initCtx, "https://accounts.google.com")
	})
	return googleProvider, googleProviderErr
}

func getAppleOIDCProvider(ctx context.Context) (*oidc.Provider, error) {
	appleProviderOnce.Do(func() {
		initCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
		defer cancel()
		appleProvider, appleProviderErr = oidc.NewProvider(initCtx, "https://appleid.apple.com")
	})
	return appleProvider, appleProviderErr
}

func normalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

func generateSixDigitCode() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%06d", n.Int64()), nil
}

func markDeviceTrustedDB(email, deviceID string) error {
	normEmail := normalizeEmail(email)
	trimmedDevice := strings.TrimSpace(deviceID)
	if normEmail == "" || trimmedDevice == "" {
		return nil
	}

	record := models.TrustedDevice{
		Email:    normEmail,
		DeviceID: trimmedDevice,
	}

	return database.DB.
		Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "email"}, {Name: "device_id"}},
			DoUpdates: clause.AssignmentColumns([]string{"updated_at"}),
		}).
		Create(&record).Error
}

func isDeviceTrustedDB(email, deviceID string) bool {
	normEmail := normalizeEmail(email)
	trimmedDevice := strings.TrimSpace(deviceID)
	if normEmail == "" || trimmedDevice == "" {
		return false
	}

	var count int64
	err := database.DB.Model(&models.TrustedDevice{}).
		Where("email = ? AND device_id = ?", normEmail, trimmedDevice).
		Count(&count).Error
	if err != nil {
		return false
	}
	return count > 0
}

// SendAuthCodeとVerifyAuthCodeで使用する、試行回数の最大値
const maxOTPAttempts = 5

// メールアドレス宛に認証コード（OTP）を送信する処理
func SendAuthCode(c *gin.Context) {
	var input struct {
		Email    string `json:"email" binding:"required,email"`
		DeviceID string `json:"device_id"`
	}

	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	email := normalizeEmail(input.Email)

	// 既に信頼済み端末としてDB登録されている場合はコード送信不要を返す
	if input.DeviceID != "" && isDeviceTrustedDB(email, input.DeviceID) {
		c.JSON(http.StatusOK, gin.H{
			"status":       "trusted_device",
			"requires_otp": false,
			"message":      "Trusted device. OTP verification skipped.",
		})
		return
	}

	code, err := generateSixDigitCode()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate verification code"})
		return
	}

	expiresAt := time.Now().Add(10 * time.Minute)
	otpRecord := models.AuthOTP{
		Email:     email,
		Code:      code,
		Attempts:  0,
		ExpiresAt: expiresAt,
	}

	err = database.DB.
		Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "email"}},
			DoUpdates: clause.AssignmentColumns([]string{"code", "attempts", "expires_at", "updated_at"}),
		}).
		Create(&otpRecord).Error
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to save verification code"})
		return
	}

	sender, err := getOTPMailer()
	if err != nil {
		log.Printf("mailer initialization error: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "mail service configuration error"})
		return
	}

	sendCtx, cancel := context.WithTimeout(c.Request.Context(), 10*time.Second)
	defer cancel()

	if err := sender.SendOTP(sendCtx, email, code); err != nil {
		log.Printf("failed to send otp email to %s: %v", email, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to send verification code"})
		return
	}

	// 本番ログにOTPコードが残らない様、開発環境かつログドライバ利用時のみ出力する
	if !strings.EqualFold(strings.TrimSpace(os.Getenv("APP_ENV")), "production") &&
		strings.ToLower(strings.TrimSpace(os.Getenv("MAIL_DRIVER"))) == "log" {
		fmt.Printf("Auth OTP for %s: %s (valid for 10m)\n", email, code)
	}

	c.JSON(http.StatusOK, gin.H{
		"status":       "code_sent",
		"requires_otp": true,
		"message":      "Verification code sent.",
	})
}

// 認証コード（OTP）を検証し、必要に応じて端末を信頼済みとしてDB登録する処理
func VerifyAuthCode(c *gin.Context) {
	var input struct {
		Email       string `json:"email" binding:"required,email"`
		Code        string `json:"code" binding:"required"`
		DeviceID    string `json:"device_id"`
		TrustDevice bool   `json:"trust_device"`
	}

	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	email := normalizeEmail(input.Email)
	code := strings.TrimSpace(input.Code)

	var otpRecord models.AuthOTP
	if err := database.DB.Where("email = ?", email).First(&otpRecord).Error; err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "verification code not found"})
		return
	}

	if time.Now().After(otpRecord.ExpiresAt) {
		database.DB.Where("email = ?", email).Delete(&models.AuthOTP{})
		c.JSON(http.StatusUnauthorized, gin.H{"error": "verification code expired"})
		return
	}

	if otpRecord.Code != code {
		nextAttempts := otpRecord.Attempts + 1
		if nextAttempts >= maxOTPAttempts {
			if err := database.DB.Where("email = ?", email).Delete(&models.AuthOTP{}).Error; err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to clear verification code"})
				return
			}
			c.JSON(http.StatusTooManyRequests, gin.H{"error": "too many invalid verification attempts"})
			return
		}

		if err := database.DB.Model(&models.AuthOTP{}).
			Where("email = ?", email).
			Update("attempts", nextAttempts).Error; err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update verification attempts"})
			return
		}

		c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid verification code"})
		return
	}

	if err := database.DB.Where("email = ?", email).Delete(&models.AuthOTP{}).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to consume verification code"})
		return
	}

	if input.TrustDevice && input.DeviceID != "" {
		if err := markDeviceTrustedDB(email, input.DeviceID); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to save trusted device"})
			return
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"status":         "verified",
		"device_trusted": input.TrustDevice,
	})
}

// ソーシャルログイン／メールログインの存在確認・ログイン処理
func SocialLogin(c *gin.Context) {
	var input struct {
		Provider    string `json:"provider" binding:"required"` // "google", "apple", "email"
		ProviderID  string `json:"provider_id"`                 // プロバイダ固有のID
		Email       string `json:"email"`
		Name        string `json:"name"`
		Password    string `json:"password"`
		IDToken     string `json:"id_token"` // フロントからid_tokenを受け取るフィールドを追加
		TrustDevice bool   `json:"trust_device"`
		DeviceID    string `json:"device_id"`
	}

	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Googleログインの場合、バックエンドでIDトークンを検証してProviderIDとEmailを確定させる
	switch input.Provider {
	case "google":
		if strings.TrimSpace(input.IDToken) == "" {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "google id token is required"})
			return
		}
		sub, verifiedEmail, err := verifyGoogleToken(c.Request.Context(), input.IDToken)
		if err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid google id token"})
			return
		}
		// 改ざんを防ぐ為、検証済みのsub（Googleのユーザー一意ID）とメールアドレスを使用
		input.ProviderID = sub
		if verifiedEmail != "" {
			input.Email = verifiedEmail
		}

	// 続：Appleの場合
	case "apple":
		if strings.TrimSpace(input.IDToken) == "" {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "apple id token is required"})
			return
		}
		sub, verifiedEmail, err := verifyAppleToken(c.Request.Context(), input.IDToken)
		if err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid apple id token"})
			return
		}

		// 改ざんを防ぐ為、検証済みのsub（Appleのユーザー一意ID）をProviderIDとして採用
		input.ProviderID = sub
		if verifiedEmail != "" {
			input.Email = verifiedEmail
		}

	// メール認証の場合、メールアドレスを正規化してProviderIDにも利用
	case "email":
		normalized := normalizeEmail(input.Email)
		if normalized == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "email is required"})
			return
		}
		if len(input.Password) < 8 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "password must be at least 8 characters"})
			return
		}
		input.Email = normalized
		if input.ProviderID == "" {
			input.ProviderID = normalized
		}

	default:
		c.JSON(http.StatusBadRequest, gin.H{"error": "unsupported provider"})
		return
	}

	// 最低限のデータが揃っているか確認
	if input.ProviderID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "provider_id is required"})
		return
	}

	var user models.User
	// ProviderIDでユーザーを検索（モデル側でuniqueIndexになっている前提）
	result := database.DB.Where("provider_id = ?", input.ProviderID).First(&user)
	if result.Error != nil {
		// 【未登録の場合】：勝手に作らず、「確認が必要」であることをフロントに伝える
		c.JSON(http.StatusOK, gin.H{
			"status":  "needs_registration",
			"message": "User not found. Please confirm registration.",
		})
		return
	}

	// メール認証の既存ユーザーならパスワード照合を行う
	if input.Provider == "email" {
		if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(input.Password)); err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid email or password"})
			return
		}
	}

	if input.TrustDevice && input.DeviceID != "" {
		if err := markDeviceTrustedDB(user.Email, input.DeviceID); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to save trusted device"})
			return
		}
	}

	// 【既存ユーザーの場合】：ログイン成功（JWTを返却）
	token, err := middleware.GenerateToken(user.ID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate token"})
		return
	}

	middleware.SetAuthCookie(c, token, authCookieMaxAgeSec)

	c.JSON(http.StatusOK, gin.H{
		"status": "logged_in",
		"token":  token,
	})
}

// 新規登録確認画面で「登録する」が押された時の処理
func RegisterUser(c *gin.Context) {
	var input struct {
		Provider    string `json:"provider" binding:"required"`
		ProviderID  string `json:"provider_id"`
		Email       string `json:"email"`
		Name        string `json:"name"`
		Password    string `json:"password"`
		IDToken     string `json:"id_token"` // フロントからid_tokenを受け取るフィールドを追加
		TrustDevice bool   `json:"trust_device"`
		DeviceID    string `json:"device_id"`
	}

	if err := c.ShouldBindJSON(&input); err != nil {
		fmt.Printf("❌ Bind error details: %v\n", err)
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// 各ログインのproviderに依る処理
	switch input.Provider {

	// Googleログインの場合、バックエンドでIDトークンを検証してProviderIDとEmailを確定させる
	case "google":
		if strings.TrimSpace(input.IDToken) == "" {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "google id token is required"})
			return
		}
		sub, verifiedEmail, err := verifyGoogleToken(c.Request.Context(), input.IDToken)
		if err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid google id token"})
			return
		}
		// 改ざんを防ぐ為、検証済みのsub（Googleのユーザー一意ID）とメールアドレスを使用
		input.ProviderID = sub
		if verifiedEmail != "" {
			input.Email = verifiedEmail
		}

	// 続：Appleの場合
	case "apple":
		if strings.TrimSpace(input.IDToken) == "" {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "apple id token is required"})
			return
		}
		sub, verifiedEmail, err := verifyAppleToken(c.Request.Context(), input.IDToken)
		if err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid apple id token"})
			return
		}
		// 改ざんを防ぐ為、検証済みのsub（Appleのユーザー一意ID）をProviderIDとして採用
		input.ProviderID = sub
		if verifiedEmail != "" {
			input.Email = verifiedEmail
		}

	// メール認証の場合、メールアドレスを正規化してProviderIDにも利用
	case "email":
		normalized := normalizeEmail(input.Email)
		if normalized == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "email is required"})
			return
		}
		if len(input.Password) < 8 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "password must be at least 8 characters"})
			return
		}
		input.Email = normalized
		if input.ProviderID == "" {
			input.ProviderID = normalized
		}

	default:
		c.JSON(http.StatusBadRequest, gin.H{"error": "unsupported provider"})
		return
	}

	// 最低限のデータが揃っているか確認
	if input.ProviderID == "" || input.Email == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "provider_id and email are required"})
		return
	}

	// 念の為重複チェック
	var existingUser models.User
	if database.DB.Where("provider_id = ?", input.ProviderID).First(&existingUser).Error == nil {
		c.JSON(http.StatusConflict, gin.H{"error": "user already exists"})
		return
	}

	// 新規ユーザー作成（Userモデルの構造に準拠）
	newUser := models.User{
		Email:      strings.TrimSpace(input.Email),
		Name:       strings.TrimSpace(input.Name),
		Provider:   input.Provider,
		ProviderID: input.ProviderID,
	}

	// パスワードが渡された場合はbcryptでハッシュ化して保存
	if input.Password != "" {
		hashed, err := bcrypt.GenerateFromPassword([]byte(input.Password), bcrypt.DefaultCost)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to hash password"})
			return
		}
		newUser.PasswordHash = string(hashed)
	}

	if err := database.DB.Create(&newUser).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to create user"})
		return
	}

	if input.TrustDevice && input.DeviceID != "" {
		if err := markDeviceTrustedDB(newUser.Email, input.DeviceID); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to save trusted device"})
			return
		}
	}

	// 登録完了後にJWTを発行してログイン状態にする
	token, err := middleware.GenerateToken(newUser.ID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate token"})
		return
	}

	middleware.SetAuthCookie(c, token, authCookieMaxAgeSec)

	c.JSON(http.StatusCreated, gin.H{
		"status": "registered_and_logged_in",
		"token":  token,
	})
}

// ログアウト処理（WebのHttpOnly Cookieを失効させる）
func Logout(c *gin.Context) {
	middleware.ClearAuthCookie(c)
	c.JSON(http.StatusOK, gin.H{
		"status":  "logged_out",
		"message": "Logged out.",
	})
}

// Google IDトークンの検証補助関数
func verifyGoogleToken(ctx context.Context, idToken string) (string, string, error) {
	clientID := strings.TrimSpace(os.Getenv("GOOGLE_CLIENT_ID"))
	if clientID == "" {
		return "", "", fmt.Errorf("GOOGLE_CLIENT_ID is not configured")
	}
	if strings.TrimSpace(idToken) == "" {
		return "", "", fmt.Errorf("idToken is empty")
	}

	provider, err := getGoogleOIDCProvider(ctx)
	if err != nil {
		return "", "", err
	}

	verifier := provider.Verifier(&oidc.Config{ClientID: clientID})
	rawToken, err := verifier.Verify(ctx, idToken)
	if err != nil {
		return "", "", err
	}

	var claims struct {
		Sub   string `json:"sub"`
		Email string `json:"email"`
	}
	if err := rawToken.Claims(&claims); err != nil {
		return "", "", err
	}

	return claims.Sub, claims.Email, nil
}

// Apple IDトークンの検証補助関数
func verifyAppleToken(ctx context.Context, idToken string) (sub string, email string, err error) {
	clientID := strings.TrimSpace(os.Getenv("APPLE_CLIENT_ID"))
	if clientID == "" {
		return "", "", fmt.Errorf("APPLE_CLIENT_ID is not configured")
	}
	if strings.TrimSpace(idToken) == "" {
		return "", "", fmt.Errorf("idToken is empty")
	}

	provider, err := getAppleOIDCProvider(ctx)
	if err != nil {
		return "", "", fmt.Errorf("failed to initialize apple oidc provider: %w", err)
	}

	verifier := provider.Verifier(&oidc.Config{
		ClientID: clientID,
	})

	rawToken, err := verifier.Verify(ctx, idToken)
	if err != nil {
		return "", "", fmt.Errorf("failed to verify apple id token: %w", err)
	}

	var claims struct {
		Sub           string `json:"sub"`
		Email         string `json:"email"`
		EmailVerified any    `json:"email_verified"` // Appleではboolまたはstringで返ることがある
	}
	if err := rawToken.Claims(&claims); err != nil {
		return "", "", fmt.Errorf("failed to parse apple token claims: %w", err)
	}

	if strings.TrimSpace(claims.Sub) == "" {
		return "", "", fmt.Errorf("apple token missing sub claim")
	}

	normEmail := normalizeEmail(claims.Email)

	return claims.Sub, normEmail, nil
}
