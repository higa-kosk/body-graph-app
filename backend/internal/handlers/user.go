package handlers

import (
	"body-graph/backend/internal/database"
	"body-graph/backend/internal/models"
	"net/http"
	"strings"
	"unicode/utf8"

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

	c.JSON(http.StatusOK, gin.H{"data": user.ToResponse()})
}

// PUT /me/name： 登録する（された）名前を変更する
func UpdateName(c *gin.Context) {
	userIDVal, exists := c.Get("user_id")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}

	userID, ok := userIDVal.(uint)
	if !ok {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "invalid user id"})
		return
	}

	var input struct {
		Name string `json:"name"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	trimmedName := strings.TrimSpace(input.Name)
	charCount := utf8.RuneCountInString(trimmedName)
	if charCount == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "name is required"})
		return
	}
	if charCount > 256 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "name must be 256 characters or fewer"})
		return
	}

	var user models.User
	if err := database.DB.First(&user, userID).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "user not found"})
		return
	}

	user.Name = trimmedName
	if err := database.DB.Save(&user).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update name"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "name updated",
		"name":    user.Name,
		"data":    user.ToResponse(),
	})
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

	userInput := models.UpdateUserInput{Height: &input.Height}
	if err := userInput.Validate(); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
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
