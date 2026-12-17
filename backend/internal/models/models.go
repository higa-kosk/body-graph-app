package models

import (
	"errors"
	"strings"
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

// -------------------------------------
// 以降、上記のデータを必要に応じて整形する処理
// -------------------------------------

type UpdateUserInput struct {
	Name   *string  `json:"name"`
	Height *float64 `json:"height"`
}

func (in UpdateUserInput) Validate() error {

	if in.Name != nil {
		trimmed := strings.TrimSpace(*in.Name)
		if trimmed == "" {
			return errors.New("名前を入力してください")
		}
		if len([]rune(trimmed)) > 256 {
			return errors.New("名前は256文字以内で入力してください（絵文字は種類によって複数文字として数えられる事があります）")
		}
	}

	if in.Height != nil {
		if *in.Height < 1 || *in.Height > 300 {
			return errors.New("身長は1～300cmの範囲で入力してください")
		}
	}
	return nil
}

type UserResponse struct {
	ID       uint    `json:"id"`
	Email    string  `json:"email"`
	Name     string  `json:"name"`
	Provider string  `json:"provider"`
	Height   float64 `json:"height"`
}

func (u User) ToResponse() UserResponse {
	return UserResponse{
		ID:       u.ID,
		Email:    u.Email,
		Name:     u.Name,
		Provider: u.Provider,
		Height:   u.Height,
	}
}

type CreateRecordInput struct {
	RecordedAt *time.Time `json:"recorded_at"`
	Weight     float64    `json:"weight"`
	BodyFat    float64    `json:"body_fat"`
	Steps      int        `json:"steps"`
	Source     string     `json:"source"`
}

func (in CreateRecordInput) Validate() error {

	if in.Weight <= 0 || in.Weight > 500 {
		return errors.New("体重は0より大きく500kg以下の範囲で入力してください")
	}

	if in.BodyFat < 0 || in.BodyFat > 75 {
		return errors.New("体脂肪率は0～75%の範囲で入力してください")
	}

	if in.Steps < 0 || in.Steps > 200000 {
		return errors.New("歩数は0～200000歩の範囲で入力してください")
	}

	if in.Source != "" {
		switch in.Source {
		case "manual", "apple_health", "google_health":
		default:
			return errors.New("記録元の種別が不正です")
		}
	}

	if in.RecordedAt != nil && in.RecordedAt.After(time.Now().Add(5*time.Minute)) {
		return errors.New("未来の記録日時は指定できません")
	}

	return nil
}

type RecordResponse struct {
	ID         uint      `json:"id"`
	UserID     uint      `json:"user_id"`
	RecordedAt time.Time `json:"recorded_at"`
	Weight     float64   `json:"weight"`
	BodyFat    float64   `json:"body_fat"`
	Steps      int       `json:"steps"`
	Source     string    `json:"source"`
}

func (r Record) ToResponse() RecordResponse {
	return RecordResponse{
		ID:         r.ID,
		UserID:     r.UserID,
		RecordedAt: r.RecordedAt,
		Weight:     r.Weight,
		BodyFat:    r.BodyFat,
		Steps:      r.Steps,
		Source:     r.Source,
	}
}
