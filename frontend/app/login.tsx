import React, { useState } from 'react'
import {
	ActivityIndicator,
	Modal,
	Platform,
	StyleSheet,
	Text,
	TextInput,
	TouchableOpacity,
	View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import * as Google from 'expo-auth-session/providers/google'
import apiClient from '@/services/api'
import { saveToken } from '@/services/auth'

type ProviderType = 'google' | 'apple' | 'email'

interface AuthPayload {
	provider: ProviderType
	provider_id: string
	email: string
	name: string
	password?: string
	id_token?: string
	trust_device?: boolean
	device_id?: string
}

// モック／実運用の切り替え（EXPO_PUBLIC_USE_AUTH_MOCKで明示的に指定、未指定時は___DEV___）
const IS_MOCK_AUTH =
	process.env.EXPO_PUBLIC_USE_AUTH_MOCK === 'true'
		? true
		: process.env.EXPO_PUBLIC_USE_AUTH_MOCK === 'false'
			? false
			: __DEV__

const MOCK_OTP_CODE = '123456'
const DEVICE_ID_KEY = 'body_graph_device_id'
const trustedDeviceMemory = new Set<string>()

const generateDefaultUserName = (): string => {
	const randomSixDigits = Math.floor(100000 + Math.random() * 900000)
	return `user_${randomSixDigits}`
}

const isValidEmail = (value: string): boolean => {
	return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
}

// Web/ネイティブ共通で端末・ブラウザ識別子を取得
const getDeviceId = (): string => {
	if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
		const saved = window.localStorage.getItem(DEVICE_ID_KEY)
		if (saved) return saved
		const created = `web_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
		window.localStorage.setItem(DEVICE_ID_KEY, created)
		return created
	}
	return `${Platform.OS}_device`
}

const isTrustedDevice = (email: string): boolean => {
	const key = `trusted:${email.trim().toLowerCase()}`
	if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
		return window.localStorage.getItem(key) === 'true'
	}
	return trustedDeviceMemory.has(key)
}

const saveTrustedDevice = (email: string, trusted: boolean): void => {
	const key = `trusted:${email.trim().toLowerCase()}`
	if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
		if (trusted) {
			window.localStorage.setItem(key, 'true')
		} else {
			window.localStorage.removeItem(key)
		}
		return
	}
	if (trusted) {
		trustedDeviceMemory.add(key)
	} else {
		trustedDeviceMemory.delete(key)
	}
}

export default function LoginScreen() {
	const router = useRouter()
	const [loading, setLoading] = useState(false)
	const [isNavigating, setIsNavigating] = useState(false)

	// 新規登録確認モダール用
	const [modalVisible, setModalVisible] = useState(false)
	const [pendingUserData, setPendingUserData] = useState<AuthPayload | null>(null)
	const [registerName, setRegisterName] = useState('')

	// メール+パスワードモーダル用
	const [emailModalVisible, setEmailModalVisible] = useState(false)
	const [emailInput, setEmailInput] = useState('')
	const [passwordInput, setPasswordInput] = useState('')
	const [trustDevice, setTrustDevice] = useState(true)

	// OTPモーダル用
	const [otpModalVisible, setOtpModalVisible] = useState(false)
	const [otpInput, setOtpInput] = useState('')
	const [pendingEmailPayload, setPendingEmailPayload] = useState<AuthPayload | null>(null)

	// 各画面・モーダル別のエラーメッセージ
	const [authError, setAuthError] = useState('')
	const [emailFormError, setEmailFormError] = useState('')
	const [otpFormError, setOtpFormError] = useState('')
	const [registerFormError, setRegisterFormError] = useState('')

	// Google認証フックの設定
	// ※clientIdにはGoogle Cloud Consoleで作成したWeb用、または各プラットフォーム用のクライアントIDを指定する
	const [request, , promptAsync] = Google.useAuthRequest({
		webClientId: process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID,
		iosClientId: process.env.EXPO_PUBLIC_IOS_GOOGLE_CLIENT_ID,
		// androidClientId: ...,
		responseType: 'id_token',
		extraParams: {
			prompt: 'select_account',
		},
	})

	if (!IS_MOCK_AUTH && request?.url) {
		const urlObj = new URL(request.url)
		console.log('query redirect_uri:', urlObj.searchParams.get('redirect_uri'))
	}

	// トークン後損五、ポップアップのクローズ完了を待ってからメインタブへ遷移
	const navigateToMainTab = async (token: string) => {
		setIsNavigating(true)
		await saveToken(token)
		setModalVisible(false)
		setEmailModalVisible(false)
		setOtpModalVisible(false)

		if (Platform.OS === 'web') {
			await new Promise((resolve) => setTimeout(resolve, 250))
		}

		router.replace('/(tabs)')
	}

	const openRegistrationModal = (payload: AuthPayload) => {
		setRegisterFormError('')
		setPendingUserData(payload)
		setRegisterName(payload.name || generateDefaultUserName())
		setModalVisible(true)
		setLoading(false)
	}

	// ログイン（存在確認）またはモック完了の共通処理
	const executeLogin = async (payload:AuthPayload) => {
		const response = await apiClient.post('/auth/login', payload)
		const data = response.data

		if (data.status == 'needs_registration') {
			openRegistrationModal(payload)
			return
		}

		if (!data.token) {
			throw new Error('JWT token was not returned from /auth/login')
		}

		if (payload.trust_device && payload.email) {
			saveTrustedDevice(payload.email, true)
		}

		await navigateToMainTab(data.token)
	}

	// Googleログインボタンが押された時
	const handleGoogleLoginPress = async () => {
		if (loading || isNavigating) return
		setAuthError('')

		try {
			setLoading(true)

			if (IS_MOCK_AUTH) {
				await executeLogin({
					provider: 'google',
					provider_id: 'mock_google_user_000001',
					email: 'google.mock@example.com',
					name: 'Googleモックユーザー',
					device_id: getDeviceId(),
				})
				return
			}

			const result = await promptAsync()

			if (result.type === 'success') {
				// 認証成功時、レスポンスからidTokenまたは認証コードを取得
				// ※expo-auth-sessionの設定によってはauthentication?.idTokenが取得できる
				const idToken = result.authentication?.idToken || result.params?.id_token

				if (!idToken) {
					throw new Error('ID Token not found from Google response')
				}

				await executeLogin({
					provider: 'google',
					provider_id: '',
					email: '',
					name: '',
					id_token: idToken,
					device_id: getDeviceId(),
				})
			} else {
				setLoading(false)
			}
		} catch (error: any) {
			console.error('Google Login error:', error)
			setAuthError('Googleログインに失敗しました。')
			setLoading(false)
			setIsNavigating(false)
		}
	}

	// Appleログインボタンが押された時
	const handleAppleLoginPress = async () => {
		if (loading || isNavigating) return
		setAuthError('')

		try {
			setLoading(true)
			// モック用のペイロード（後々本番SDKを導入する際は、ここに取得した情報を渡す）
			const payload: AuthPayload = IS_MOCK_AUTH
				? {
					provider: 'apple',
					provider_id: 'mock_apple_user_000001',
					email: 'apple.user@example.com',
					name: 'Appleモックユーザー',
					device_id: getDeviceId(),
				}
				: {
					provider: 'apple',
					provider_id: '',
					email: '',
					name: '',
					device_id: getDeviceId(),
				}
			await executeLogin(payload)
		} catch (error: any) {
			console.error('Apple Login error:', error)
			setAuthError('Apple認証に失敗しました。')
			setLoading(false)
			setIsNavigating(false)
		}
	}

	// メールアドレス入力モーダルを開く
	const handleOpenEmailModal = () => {
		if (loading || isNavigating) return
		setAuthError('')
		setEmailFormError('')
		setOtpFormError('')
		setEmailInput('')
		setPasswordInput('')
		setOtpInput('')
		setTrustDevice(true)
		setEmailModalVisible(true)
	}

	// メール+パスワード送信（信頼済み端末ならOTP省略）
	const handleSubmitEmailForm = async () => {
		if (loading || isNavigating) return
		setEmailFormError('')

		const trimmedEmail = emailInput.trim().toLowerCase()
		if (!isValidEmail(trimmedEmail)) {
			setEmailFormError('正しいメールアドレスを入力してください')
			return
		}
		if (!passwordInput || passwordInput.length < 8) {
			setEmailFormError('パスワードは8文字以上で入力してください。')
			return
		}

		const payload: AuthPayload = {
			provider: 'email',
			provider_id: trimmedEmail,
			email: trimmedEmail,
			name: generateDefaultUserName(),
			password: passwordInput,
			trust_device: trustDevice,
			device_id: getDeviceId(),
		}

		try {
			setLoading(true)

			if (isTrustedDevice(trimmedEmail)) {
				await executeLogin(payload)
				return
			}

			if (!IS_MOCK_AUTH) {
				await apiClient.post('/auth/send-code', {
					email: trimmedEmail,
					device_id: payload.device_id,
				})
			}

			setEmailModalVisible(false)
			setPendingEmailPayload(payload)
			setOtpFormError('')
			setOtpModalVisible(true)
			setLoading(false)
		} catch (error: any) {
			console.error('Email login error:', error)
			setEmailFormError('メールアドレスでの手続きに失敗しました。入力内容や通信状況をご確認ください。')
			setLoading(false)
			setIsNavigating(false)
		}
	}

	// 認証コード確認
	const handleVerifyOtp = async () => {
		if (!pendingEmailPayload || loading || isNavigating) return
		setOtpFormError('')

		const code = otpInput.trim()
		if (IS_MOCK_AUTH && code !== MOCK_OTP_CODE && !/^\d{6}$/.test(code)) {
			setOtpFormError(`確認コードは${MOCK_OTP_CODE}（または6桁の数字）を入力してください。`)
			return
		}
		if (!IS_MOCK_AUTH && code.length < 4) {
			setOtpFormError('認証コードを入力してください。')
			return
		}

		try {
			setLoading(true)

			if (!IS_MOCK_AUTH) {
				await apiClient.post('/auth/verify-code', {
					email: pendingEmailPayload.email,
					device_id: pendingEmailPayload.device_id,
					code,
					trust_device: pendingEmailPayload.trust_device,
				})
			}

			await executeLogin(pendingEmailPayload)
			setPendingEmailPayload(null)
		} catch (error: any) {
			console.error('OTP verify error:', error)
			const status = error?.response?.status
			if (status == 429) {
				setOtpFormError('試行回数の上限に達しました。最初からやり直してください。')
			} else {
				setOtpFormError('認証コードが正しくないか、有効期限が切れています。')
			}
			setLoading(false)
			setIsNavigating(false)
		}
	}

	// モーダルで「登録する」が選択された時の新規登録実行
	const handleConfirmRegister = async () => {
		if (!pendingUserData || loading || isNavigating) return
		setRegisterFormError('')

		const finalName = registerName.trim() || generateDefaultUserName()
		if (finalName.length > 256) {
			setRegisterFormError('ユーザー名は256文字以内で入力してください。')
			return
		}

		try {
			setLoading(true)
			const registerPayload: AuthPayload = {
				...pendingUserData,
				name: finalName,
				device_id: pendingUserData.device_id || getDeviceId(),
			}

			const response = await apiClient.post('/auth/register', registerPayload)
			const data = response.data

			if (!data.token) {
				throw new Error('JWT token was not returned.')
			}

			if (registerPayload.trust_device && registerPayload.email) {
				saveTrustedDevice(registerPayload.email, true)
			}
			
			await navigateToMainTab(data.token)

		} catch (error: any) {
			console.error('Register error:', error)
			setRegisterFormError('新規登録処理に失敗しました。')
			setLoading(false)
			setIsNavigating(false)
		}
	}

	const isGoogleDisabled = loading || isNavigating || (!IS_MOCK_AUTH && !request)
	const showOverlay = loading || isNavigating

	return (
		<SafeAreaView style={styles.container}>
			<View style={styles.content}>
				<Text style={styles.title}>Body Graph</Text>
				<Text style={styles.subtitle}>日々の体重・体脂肪・歩数をシンプルに管理</Text>

				{/* Googleログインボタン */}
				<TouchableOpacity
					style={[styles.googleButton, isGoogleDisabled && styles.disabledButton]}
					onPress={handleGoogleLoginPress}
					disabled={isGoogleDisabled}
				>
					<Text style={styles.buttonText}>Googleでログイン</Text>
				</TouchableOpacity>

				{/* Appleログインボタン（モック） */}
				<TouchableOpacity
					style={[styles.appleButton, showOverlay && styles.disabledButton]}
					onPress={handleAppleLoginPress}
					disabled={showOverlay}
				>
					<Text style={styles.appleButtonText}>Appleでサインイン</Text>
				</TouchableOpacity>

				{/* メールアドレス登録・ログインボタン */}
				<TouchableOpacity
					style={[styles.emailButton, showOverlay && styles.disabledButton]}
					onPress={handleOpenEmailModal}
					disabled={showOverlay}
				>
					<Text style={styles.emailButtonText}>メールアドレスで登録・ログイン</Text>
				</TouchableOpacity>
				{authError !== '' && (
					<View style={styles.errorBanner}>
						<Text style={styles.errorText}>{authError}</Text>
					</View>
				)}

				{showOverlay && (
					<View style={styles.fullScreenOverlay} pointerEvents='auto'>
						<ActivityIndicator size='large' color='#4cc9f0' />
						<Text style={styles.overlayText}>
							{isNavigating ? 'ホーム画面へ移動中...' : '認証処理中...'}
						</Text>
					</View>
				)}
			</View>

			{/* メール+パスワード入力モーダル */}
			<Modal visible={emailModalVisible} transparent={true} animationType='fade'>
				<View style={styles.modalOverlay}>
					<View style={styles.modalCard}>
						<Text style={styles.modalTitle}>メールアドレスで登録・ログイン</Text>
						<Text style={styles.modalText}>
							メールアドレスとパスワード（8文字以上）を入力してください。{'\n'}
							{IS_MOCK_AUTH ? `（モック確認コード： ${MOCK_OTP_CODE}）` : ''}
						</Text>

						<Text style={styles.inputLabel}>メールアドレス（必須）</Text>
						<TextInput
							style={styles.nameInput}
							value={emailInput}
							onChangeText={setEmailInput}
							placeholder='例： user@example.com'
							placeholderTextColor='#8d99ae'
							keyboardType='email-address'
							autoCapitalize='none'
							autoCorrect={false}
							editable={!showOverlay}
						/>

						<Text style={styles.inputLabel}>パスワード（必須・8文字以上）</Text>
						<TextInput
							style={styles.nameInput}
							value={passwordInput}
							onChangeText={setPasswordInput}
							placeholder='8文字以上のパスワード'
							placeholderTextColor='#8d99ae'
							secureTextEntry
							autoCapitalize='none'
							autoCorrect={false}
							editable={!showOverlay}
						/>

						<TouchableOpacity
							style={styles.checkboxRow}
							onPress={() => setTrustDevice((prev) => !prev)}
							disabled={showOverlay}
							activeOpacity={0.8}
						>
							<View style={[styles.checkboxBox, trustDevice && styles.checkboxBoxChecked]}>
								{trustDevice && <Text style={styles.checkboxMark}>✓</Text>}
							</View>
							<Text style={styles.checkboxLabel}>
								この端末／ブラウザを信頼する（2回目以降は認証コードを不要にする）
							</Text>
						</TouchableOpacity>

						{emailFormError !== '' && (
							<View style={styles.errorBanner}>
								<Text style={styles.errorText}>{emailFormError}</Text>
							</View>
						)}
						<View style={styles.modalButtons}>
							<TouchableOpacity
								style={[styles.modalBtn, styles.cancelBtn]}
								onPress={() => setEmailModalVisible(false)}
								disabled={showOverlay}
							>
								<Text style={styles.cancelBtnText}>キャンセル</Text>
							</TouchableOpacity>

							<TouchableOpacity
								style={[styles.modalBtn, styles.registerBtn]}
								onPress={handleSubmitEmailForm}
								disabled={showOverlay}
							>
								<Text style={styles.registerBtnText}>次へ</Text>
							</TouchableOpacity>
						</View>
					</View>
				</View>
			</Modal>

			{/* 認証コード（OTP）確認モーダル */}
			<Modal visible={otpModalVisible} transparent={true} animationType='fade'>
				<View style={styles.modalOverlay}>
					<View style={styles.modalCard}>
						<Text style={styles.modalTitle}>認証コードの確認</Text>
						<Text style={styles.modalText}>
							{pendingEmailPayload?.email}宛ての認証コードを入力してください。{'\n'}
							{IS_MOCK_AUTH ? `モック用コード：${MOCK_OTP_CODE}` : ''}
						</Text>

						<Text style={styles.inputLabel}>認証コード</Text>
						<TextInput
							style={styles.nameInput}
							value={otpInput}
							onChangeText={setOtpInput}
							placeholder={`例： ${MOCK_OTP_CODE}`}
							placeholderTextColor='#8d99ae'
							keyboardType='number-pad'
							maxLength={8}
							editable={!showOverlay}
						/>

						{otpFormError !== '' && (
							<View style={styles.errorBanner}>
								<Text style={styles.errorText}>{otpFormError}</Text>
							</View>
						)}
						<View style={styles.modalButtons}>
							<TouchableOpacity
								style={[styles.modalBtn, styles.cancelBtn]}
								onPress={() => setOtpModalVisible(false)}
								disabled={showOverlay}
							>
								<Text style={styles.cancelBtnText}>戻る</Text>
							</TouchableOpacity>

							<TouchableOpacity
								style={[styles.modalBtn, styles.registerBtn]}
								onPress={handleVerifyOtp}
								disabled={showOverlay}
							>
								<Text style={styles.registerBtnText}>確認する</Text>
							</TouchableOpacity>
						</View>
					</View>
				</View>
			</Modal>

			{/* 新規登録の意思を確認するカスタムモーダル */}
			<Modal visible={modalVisible} transparent={true} animationType='fade'>
				<View style={styles.modalOverlay}>
					<View style={styles.modalCard}>
						<Text style={styles.modalTitle}>新規登録の確認</Text>
						<Text style={styles.modalText}>
							登録されているアカウントが見つかりませんでした。{'\n'}
							新しくアカウントを作成して利用を開始しますか？
						</Text>

						<Text style={styles.inputLabel}>ユーザーネーム</Text>
						<TextInput
							style={styles.nameInput}
							value={registerName}
							onChangeText={setRegisterName}
							placeholder='例： user_123456'
							placeholderTextColor='#8d99ae'
							maxLength={256}
							editable={!showOverlay}
						/>

						{registerFormError !== '' && (
							<View style={styles.errorBanner}>
								<Text style={styles.errorText}>{registerFormError}</Text>
							</View>
						)}
						<View style={styles.modalButtons}>
							<TouchableOpacity
								style={[styles.modalBtn, styles.cancelBtn]}
								onPress={() => {
									setModalVisible(false)
									setPendingUserData(null) // キャンセル時にクリア
									setRegisterName('')
								}}
								disabled={showOverlay}
							>
								<Text style={styles.cancelBtnText}>キャンセル</Text>
							</TouchableOpacity>

							<TouchableOpacity
								style={[styles.modalBtn, styles.registerBtn]}
								onPress={handleConfirmRegister}
								disabled={showOverlay}
							>
								<Text style={styles.registerBtnText}>登録する</Text>
							</TouchableOpacity>
						</View>
					</View>
				</View>
			</Modal>
		</SafeAreaView>
	)
}

const styles = StyleSheet.create({
	container: {
		flex: 1,
		justifyContent: 'center',
		alignItems: 'center',
		backgroundColor: '#0b132b',
		padding: 20,
	},
	content: {
		width: '100%',
		maxWidth: 400,
		alignItems: 'center',
	},
	title: {
		fontSize: 32,
		fontWeight: '900',
		color: '#4cc9f0',
		marginBottom: 8,
		letterSpacing: 1,
	},
	subtitle: {
		fontSize: 14,
		color: '#8d99ae',
		marginBottom: 48,
		textAlign: 'center',
	},
	googleButton: {
		width: '100%',
		height: 52,
		backgroundColor: '#4285F4',
		justifyContent: 'center',
		alignItems: 'center',
		borderRadius: 16,
		marginBottom: 16,
		shadowColor: '#000',
		shadowOffset: { width: 0, height: 4 },
		shadowOpacity: 0.2,
		shadowRadius: 6,
		elevation: 4,
	},
	appleButton: {
		width: '100%',
		height: 52,
		backgroundColor: '#ffffff',
		justifyContent: 'center',
		alignItems: 'center',
		borderRadius: 16,
		marginBottom: 16,
		shadowColor: '#000',
		shadowOffset: { width: 0, height: 4 },
		shadowOpacity: 0.2,
		shadowRadius: 6,
		elevation: 4,
	},
	appleButtonText: {
		color: '#000000',
		fontSize: 16,
		fontWeight: 'bold',
	},
	emailButton: {
		width: '100%',
		height: 52,
		backgroundColor: '#1c2541',
		borderWidth: 1.5,
		borderColor: '#4cc9f0',
		justifyContent: 'center',
		alignItems: 'center',
		borderRadius: 16,
		shadowColor: '#000',
		shadowOffset: { width: 0, height: 4 },
		shadowOpacity: 0.2,
		shadowRadius: 6,
		elevation: 4,
	},
	emailButtonText: {
		color: '#4cc9f0',
		fontSize: 16,
		fontWeight: 'bold',
	},
	disabledButton: {
		opacity: 0.6,
	},
	buttonText: {
		color: '#fff',
		fontSize: 16,
		fontWeight: 'bold',
	},
	modalOverlay: {
		flex: 1,
		backgroundColor: 'rgba(0, 0, 0, 0.7)',
		justifyContent: 'center',
		alignItems: 'center',
		padding: 16,
	},
	modalCard: {
		backgroundColor: '#1c2541',
		borderRadius: 24,
		padding: 24,
		width: '100%',
		maxWidth: 380,
		borderWidth: 1,
		borderColor: 'rgba(255, 255, 255, 0.1)',
	},
	modalTitle: {
		fontSize: 20,
		fontWeight: 'bold',
		color: '#4cc9f0',
		marginBottom: 12,
		textAlign: 'center',
	},
	modalText: {
		fontSize: 14,
		color: '#ffffff',
		textAlign: 'center',
		lineHeight: 22,
		marginBottom: 18,
	},
	inputLabel: {
		fontSize: 12,
		color: '#8d99ae',
		fontWeight: '700',
		marginBottom: 6,
	},
	nameInput: {
		borderWidth: 1.5,
		borderColor: 'rgba(255, 255, 255, 0.2)',
		borderRadius: 12,
		paddingHorizontal: 14,
		paddingVertical: 10,
		fontSize: 15,
		color: '#ffffff',
		backgroundColor: '#0b132b',
		marginBottom: 16,
	},
	checkboxRow: {
		flexDirection: 'row',
		alignItems: 'center',
		marginBottom: 20,
		gap: 10,
	},
	checkboxBox: {
		width: 22,
		height: 22,
		borderRadius: 6,
		borderWidth: 1.5,
		borderColor: '#4cc9f0',
		backgroundColor: '#0b132b',
		justifyContent: 'center',
		alignItems: 'center',
	},
	checkboxBoxChecked: {
		backgroundColor: '#4cc9f0',
	},
	checkboxMark: {
		color: '#0b132b',
		fontSize: 14,
		fontWeight: '900',
	},
	checkboxLabel: {
		flex: 1,
		fontSize: 12,
		color: '#e0fbfc',
		lineHeight: 18,
	},
	modalButtons: {
		flexDirection: 'row',
		gap: 12,
	},
	modalBtn: {
		flex: 1,
		paddingVertical: 14,
		borderRadius: 12,
		alignItems: 'center',
	},
	cancelBtn: {
		backgroundColor: 'rgba(255, 255, 255, 0.08)',
	},
	cancelBtnText: {
		color: '#8d99ae',
		fontWeight: 'bold',
	},
	registerBtn: {
		backgroundColor: '#ffd166',
	},
	registerBtnText: {
		color: '#0b132b',
		fontWeight: '900',
	},
	fullScreenOverlay: {
		...StyleSheet.absoluteFill,
		backgroundColor: '#0b132b',
		justifyContent: 'center',
		alignItems: 'center',
		zIndex: 999,
	},
	overlayText: {
		marginTop: 14,
		color: '#e0fbfc',
		fontSize: 14,
		fontWeight: '600',
	},
	errorBanner: {
		width: '100%',
		backgroundColor: 'rgba(255, 107, 107, 0.14)',
		borderWidth: 1,
		borderColor: '#ff6b6b',
		borderRadius: 10,
		paddingVertical: 10,
		paddingHorizontal: 12,
		marginTop: 12,
		marginBottom: 14,
	},
	errorText: {
		color: '#ff6b6b',
		fontSize: 13,
		fontWeight: '600',
		lineHeight: 18,
		textAlign: 'center',
	},
})