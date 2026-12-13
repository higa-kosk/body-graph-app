package models

import (
	"time"
)

type User struct {
	ID           uint      `gorm:"primaryKey" json:"id"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
	Email        string    `gorm:"uniqueIndex;not null" json:"email"`
	Name         string    `json:"name"`
	Provider     string    `gorm:"not null" json:"provider"`
	ProviderID   string    `gorm:"uniqueIndex;not null" json:"provider_id"`
	PasswordHash string    `json:"-"`      // メール認証用（APIレスポンスには含めない）
	Height       float64   `json:"height"` // 身長（cm）
	Records      []Record  `json:"records,omitempty"`
}

type AuthOTP struct {
	ID        uint      `gorm:"primaryKey" json:"id"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
	Email     string    `gorm:"size:255;uniqueIndex;not null" json:"email"`
	Code      string    `gorm:"size:16;not null" json:"-"`
	ExpiresAt time.Time `gorm:"index;not null" json:"expires_at"`
	Attempts  int       `gorm:"default:0" json:"attempts"`
}

type TrustedDevice struct {
	ID        uint      `gorm:"primaryKey" json:"id"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
	Email     string    `gorm:"size:255;uniqueIndex:idx_trusted_email_device;not null" json:"email"`
	DeviceID  string    `gorm:"size:255;uniqueIndex:idx_trusted_email_device;not null" json:"device_id"`
}

type Record struct {
	ID         uint      `gorm:"primaryKey" json:"id"`
	CreatedAt  time.Time `json:"created_at"`
	UpdatedAt  time.Time `json:"updated_at"`
	UserID     uint      `gorm:"index;not null" json:"user_id"`
	RecordedAt time.Time `gorm:"index;not null" json:"recorded_at"` // 記録日時（入力したその瞬間のスナップショット）
	Weight     float64   `gorm:"not null" json:"weight"`            // 体重（kg）
	BodyFat    float64   `json:"body_fat"`                          // 体脂肪率（%）
	Steps      int       `json:"steps"`                             // その時までの歩数
	Source     string    `json:"source"`                            // "manual", "apple_health", "google_health"
}
