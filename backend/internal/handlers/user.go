package handlers

import (
	"body-graph/backend/internal/database"
	"body-graph/backend/internal/models"
	"net/http"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type UpdateHeightInput struct {
	Height float64 `json:"height" binding:"required"`
}

// GET /me：ログイン中のユーザー情報を取得
func GetMe(c *gin.Context) {
	userID, exists := c.Get("user_id")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}

	var user models.User
	if err := database.DB.First(&user, userID.(uint)).Error; err != nil {
		if err == gorm.ErrRecordNotFound {
			c.JSON(http.StatusNotFound, gin.H{"error": "user not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to fetch user"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"data": user})
}

// PUT /me/height: ログイン中ユーザーの身長を更新
func UpdateHeight(c *gin.Context) {
	userID, exists := c.Get("user_id")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}

	var input UpdateHeightInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	if input.Height <= 0 || input.Height > 300 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "height must be between 0 and 300"})
		return
	}

	if err := database.DB.Model(&models.User{}).
		Where("id = ?", userID.(uint)).
		Update("height", input.Height).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update height"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "height updated successfully",
		"data": gin.H{
			"height": input.Height,
		},
	})
}
