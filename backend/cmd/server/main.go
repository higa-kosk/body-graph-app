package main

import (
	"body-graph/backend/internal/database"
	"body-graph/backend/internal/handlers"
	"body-graph/backend/internal/middleware"
	"log"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"github.com/joho/godotenv"
)

func isProduction() bool {
	return strings.EqualFold(strings.TrimSpace(os.Getenv("APP_ENV")), "production")
}

func main() {
	// 環境変数の切り替えと.envの読み込み
	loadEnv()

	// 起動時の必須シークレット検証（設定漏れによる起動を防止）
	validateRequiredEnv()

	if isProduction() {
		gin.SetMode(gin.ReleaseMode)
	}
	// DB接続
	database.ConnectDB()

	r := gin.Default()

	// ホスト側Nginx（127.0.0.1）からの転送のみ信頼する
	if err := r.SetTrustedProxies([]string{"127.0.0.1"}); err != nil {
		log.Fatal("Failed to set trusted proxies: ", err)
	}

	allowedOrigins := parseAllowedOrigins(
		os.Getenv("ALLOWED_ORIGINS"),
		os.Getenv("IPAddress"),
		os.Getenv("APP_ENV"),
	)

	r.Use(cors.New(cors.Config{
		AllowOriginFunc: func(origin string) bool {
			return isOriginAllowed(origin, allowedOrigins)
		},
		AllowMethods:     []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Authorization", "X-VIP-Key"},
		ExposeHeaders:    []string{"Content-Length"},
		AllowCredentials: true,
		MaxAge:           12 * time.Hour,
	}))

	api := r.Group("/api/v1")
	{
		// 検証用
		api.GET("/ping", func(c *gin.Context) {
			c.JSON(200, gin.H{"message": "pong"})
		})

		// パブリックグループ
		publicGroup := api.Group("/")
		publicGroup.Use(middleware.VIPKeyMiddleware())
		{
			publicGroup.POST("/auth/login", handlers.SocialLogin)
			publicGroup.POST("/auth/logout", handlers.Logout)
			publicGroup.POST("/auth/register", handlers.RegisterUser)
			publicGroup.POST("/auth/send-code", handlers.SendAuthCode)
			publicGroup.POST("/auth/verify-code", handlers.VerifyAuthCode)
		}

		// セキュアグループ
		secureGroup := api.Group("/")
		secureGroup.Use(middleware.VIPKeyMiddleware())
		secureGroup.Use(middleware.AuthMiddleware())
		{
			secureGroup.POST("/records", handlers.CreateRecord)
			secureGroup.GET("/records", handlers.GetRecords)
			secureGroup.GET("/me", handlers.GetMe)
			secureGroup.PUT("/me/name", handlers.UpdateName)
			secureGroup.PUT("/me/height", handlers.UpdateHeight)
		}
	}

	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = "8080"
	}
	if err := r.Run(":" + port); err != nil {
		log.Fatal("Failed to start server: ", err)
	}
}

func validateRequiredEnv() {
	missing := []string{}
	if strings.TrimSpace(os.Getenv("JWT_SECRET")) == "" {
		missing = append(missing, "JWT_SECRET")
	}
	if strings.TrimSpace(os.Getenv("VIP_SECRET_KEY")) == "" {
		missing = append(missing, "VIP_SECRET_KEY")
	}
	if len(missing) > 0 {
		log.Fatalf("Missing required environment variables: %s", strings.Join(missing, ", "))
	}
}

func parseAllowedOrigins(originsEnv, ipEnv, appEnv string) map[string]struct{} {
	allowed := make(map[string]struct{})
	prod := strings.EqualFold(strings.TrimSpace(appEnv), "production")

	for _, raw := range strings.Split(originsEnv, ",") {
		norm := normalizeOrigin(raw)
		if norm == "" {
			continue
		}
		if prod && strings.HasPrefix(norm, "http://") {
			log.Printf("Ignoring insecure http origin in production ALLOWED_ORIGINS: %s", norm)
			continue
		}
		allowed[norm] = struct{}{}
	}

	// 開発環境のみローカル/IPオリジンを許可（本番ではALLOWED_ORIGINSを明示指定）
	if !prod {
		devCandidates := []string{
			"http://localhost:8081",
			"http://localhost:3000",
			"http://127.0.0.1:8081",
			"http://127.0.0.1:3000",
		}

		// 既存のIPAddress環境変数との後方互換
		if ip := strings.TrimSpace(ipEnv); ip != "" {
			if strings.HasPrefix(ip, "http://") || strings.HasPrefix(ip, "https://") {
				devCandidates = append(devCandidates, ip)
			} else {
				devCandidates = append(devCandidates,
					"http://"+ip+":8081",
					"http://"+ip+":3000",
				)
			}
		}

		for _, devOrigin := range devCandidates {
			if norm := normalizeOrigin(devOrigin); norm != "" {
				allowed[norm] = struct{}{}
			}
		}
	}

	return allowed
}

func normalizeOrigin(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme == "" || u.Host == "" {
		return ""
	}
	return strings.ToLower(u.Scheme) + "://" + strings.ToLower(u.Host)
}

func isOriginAllowed(origin string, allowed map[string]struct{}) bool {
	norm := normalizeOrigin(origin)
	if norm == "" {
		return false
	}
	_, ok := allowed[norm]
	return ok
}

// 環境に応じて適切な.envファイルを読み込み関数
func loadEnv() {
	// 本番環境では.envファイルを読まず、システム環境変数をそのまま使う
	if isProduction() {
		log.Println("Running in production mode: using system environment variables")
		return
	}

	// ローカル開発時のみ.env.developmentを読み込む
	filename := "../../.env.development"
	// 指定したファイルを読み込む（ファイルが存在しない場合は警告をお出すかフォールバック）
	if err := godotenv.Load(filename); err != nil {
		log.Printf("Warning: Could not load %s file: %v. Falling back to system environment variables.", filename, err)
	} else {
		log.Printf("Loaded environment from %s", filename)
	}
}
