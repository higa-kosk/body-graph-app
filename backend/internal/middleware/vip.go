package middleware

import (
	"crypto/subtle"
	"log"
	"net/http"
	"os"
	"strings"

	"github.com/gin-gonic/gin"
)

// VIPKeyMiddleware 正規のモバイルアプリからの通信であるかをカスタムヘッダーで検証
func VIPKeyMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		serverKey := strings.TrimSpace(os.Getenv("VIP_SECRET_KEY"))
		if serverKey == "" {
			log.Println("VIP_SECRET_KEY is not configured")
			c.JSON(http.StatusInternalServerError, gin.H{"error": "server configuration error"})
			c.Abort()
			return
		}
		clientKey := c.GetHeader("X-VIP-Key")
		if len(clientKey) != len(serverKey) || subtle.ConstantTimeCompare([]byte(clientKey), []byte(serverKey)) != 1 {
			c.JSON(http.StatusForbidden, gin.H{"error": "アクセスが拒否されました"})
			c.Abort()
			return
		}

		c.Next()
	}
}
