package main

import (
	"body-graph/backend/internal/database"
	"body-graph/backend/internal/handlers"
	"body-graph/backend/internal/middleware"
	"log"
	"os"
	"strings"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"github.com/joho/godotenv"
)

func main() {
	// 環境変数の切り替えと.envの読み込み
	loadEnv()

	// DB接続
	database.ConnectDB()

	r := gin.Default()

	allowedIP := os.Getenv("IPAddress")

	r.Use(cors.New(cors.Config{
		AllowOriginFunc: func(origin string) bool {
			if allowedIP != "" && strings.Contains(origin, allowedIP) {
				return true
			}
			return strings.Contains(origin, "localhost")
		},
		AllowMethods:     []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Authorization", "X-VIP-Key"},
		ExposeHeaders:    []string{"Content-Length"},
		AllowCredentials: true,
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
			publicGroup.POST("/auth/register", handlers.RegisterUser)
			publicGroup.POST("/auth/send-code", handlers.SendAuthCode)
			publicGroup.POST("/auth/verify-code", handlers.VerifyAuthCode)
		}

		// セキュアグループ
		secureGroup := api.Group("/")
		secureGroup.Use(middleware.VIPKeyMiddleware())
		secureGroup.Use(middleware.AuthMiddleware())
		//secureGroup.Use(TempAuthMiddleware()) // 本物のAuthMiddlewareの代わりにこれを挟む
		{
			secureGroup.POST("/records", handlers.CreateRecord)
			secureGroup.GET("/records", handlers.GetRecords)
			secureGroup.GET("/me", handlers.GetMe)
			secureGroup.PUT("/me/name", handlers.UpdateName)
			secureGroup.PUT("/me/height", handlers.UpdateHeight)
		}
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	r.Run(":" + port)
}

// 環境に応じて適切な.envファイルを読み込み関数
func loadEnv() {
	// APP_ENVが指定されていなければデフォルトで"development"にする
	env := os.Getenv("APP_ENV")
	if env == "" {
		env = "development"
	}

	// 本番環境では.envファイルを読まず、システム環境変数をそのまま使う
	if env == "production" {
		log.Println("Running in production mode: using system environment variables")
		return
	}

	// ローカル開発時のみ.env.developmentを読み込む
	filename := "../.env.development"
	// 指定したファイルを読み込む（ファイルが存在しない場合は警告をお出すかフォールバック）
	err := godotenv.Load(filename)
	if err != nil {
		log.Printf("Warning: Could not load %s file: %v. Falling back to system environment variables.", filename, err)
	} else {
		log.Printf("Loaded environment from %s", filename)
	}
}

// テスト用に常に userID = 1をセットするだけの簡易ミドルウェア
func TempAuthMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Set("user_id", uint(1)) // 仮のユーザーIDをセット
		c.Next()
	}
}
