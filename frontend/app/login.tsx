import React, { useState } from 'react'
import {
	ActivityIndicator,
	Alert,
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

const generateDefaultUserName = (): string => {
	const randomSixDigits = Math.floor(100000 + Math.random() * 900000)
	return `user_${randomSixDigits}`
}

export default function LoginScreen() {
	const router = useRouter()
	const [loading, setLoading] = useState(false)
	const [isNavigating, setIsNavigating] = useState(false)
	const [modalVisible, setModalVisible] = useState(false)
	const [pendingUserData, setPendingUserData] = useState<any>(null)
	const [registerName, setRegisterName] = useState('')

	// Google認証フックの設定
	// ※clientIdにはGoogle Cloud Consoleで作成したWeb用、または各プラットフォーム用のクライアントIDを指定する
	const [request, , promptAsync] = Google.useAuthRequest({
		webClientId: process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID,
		iosClientId: process.env.EXPO_PUBLIC_IOS_GOOGLE_CLIENT_ID,
		// androidClientId: ...,
		responseType: 'id_token',
		extraParams: {
			prompt: 'select_account',
		}
	})
	if (request?.url) {
	const urlObj = new URL(request.url)
	console.log('query redirect_uri:', urlObj.searchParams.get('redirect_uri'))
}

	// トークン後損五、ポップアップのクローズ完了を待ってからメインタブへ遷移
	const navigateToMainTab = async (token: string) => {
		setIsNavigating(true)
		await saveToken(token)
		setModalVisible(false)

		if (Platform.OS === 'web') {
			await new Promise((resolve) => setTimeout(resolve, 250))
		}

		router.replace('/(tabs)')
	}

	const openRegistrationModal = (payload: any) => {
		setPendingUserData(payload)
		setRegisterName(generateDefaultUserName())
		setModalVisible(true)
		setLoading(false)
	}

	// Googleログインボタンが押された時
	const handleGoogleLoginPress = async () => {
		if (loading || isNavigating) return

		try {
			setLoading(true)
			const result = await promptAsync()

			if (result.type === 'success') {
				// 認証成功時、レスポンスからidTokenまたは認証コードを取得
				// ※expo-auth-sessionの設定によってはauthentication?.idTokenが取得できる
				const idToken = result.authentication?.idToken || result.params?.id_token

				if (!idToken) {
					throw new Error('ID Token not found from Google response')
				}

				// Googleのユーザー情報を取得するか、あるいはidTokenをそのままバックエンドへ投げる
				// ここではバックエンド側でverifyGoogleTokenがidTokenを検証する設計とする
				const googlePayload = {
					provider: 'google',
					provider_id: '', // バックエンド側でidTokenから検証・抽出する為空で良い
					email: '', // 同上
					name: '',
					id_token: idToken,
				}

				const apiResponse = await apiClient.post('/auth/login', googlePayload)
				const data = apiResponse.data

				if (data.status === 'needs_registration') {
					openRegistrationModal(googlePayload)
				} else {
					await navigateToMainTab(data.token)
				}
			} else {
				console.log('Google Sing-In canceled or dismissed')
				setLoading(false)
			}
		} catch (error: any) {
			console.error('Google Login error:', error)
			Alert.alert('ログイン失敗', 'Googleログインに失敗しました。')
			setLoading(false)
			setIsNavigating(false)
		}
	}

	// ログイン（存在確認）の実行
	const handleAppleLoginMock = async () => {
		if (loading || isNavigating) return

		try {
			setLoading(true)
			// モック用のペイロード（後々本番SDKを導入する際は、ここに取得した情報を渡す）
			const mockPayload = {
				provider: 'apple',
				provider_id: `mock_apple_user_${Math.floor(Math.random() * 1000000)
					.toString()
					.padStart(6, '0')}`,
				email: 'apple.user@example.com',
				name: 'Appleモックユーザー',
			}

			// バックエンドの/auth/loginにリクエスト
			const response = await apiClient.post('/auth/login', mockPayload)
			const data = response.data

			if (data.status === 'needs_registration') {
				// 未登録の場合：勝手に作らず、データを保持して確認モーダルを表示
				setPendingUserData(mockPayload)
				setModalVisible(true)
				setLoading(false)
			} else {
				// 既存ユーザーの場合：JWTを保存してホームへ遷移
				await navigateToMainTab(data.token)
			}
		} catch (error: any) {
			console.error('Apple(Mock) Login error:', error)
			Alert.alert('ログイン失敗', '認証に失敗しました。時間をおいて再度お試しください。')
			setLoading(false)
			setIsNavigating(false)
		}
	}

	// モーダルで「登録する」が選択された時の新規登録実行
	const handleConfirmRegister = async () => {
		if (!pendingUserData || loading || isNavigating) return

		const finalName = registerName.trim() || generateDefaultUserName()
		if (finalName.length > 256) {
			Alert.alert('入力エラー', 'ユーザー名は256文字以内で入力してください')
			return
		}

		try {
			setLoading(true)
			const registerPayload = {
				...pendingUserData,
				name: finalName,
			}
			const response = await apiClient.post('/auth/register', registerPayload)
			const data = response.data

			if (data.token) {
				await navigateToMainTab(data.token)
			}
		} catch (error: any) {
			Alert.alert('エラー', '新規登録処理に失敗しました')
			setLoading(false)
			setIsNavigating(false)
		}
	}

	const showOverlay = loading || isNavigating

	return (
		<SafeAreaView style={styles.container}>
			<View style={styles.content}>
				<Text style={styles.title}>Body Graph</Text>
				<Text style={styles.subtitle}>日々の体重・体脂肪・歩数をシンプルに管理</Text>

				{/* Googleログインボタン */}
				<TouchableOpacity
					style={[styles.googleButton, (!request || showOverlay) && styles.disabledButton]}
					onPress={() => handleGoogleLoginPress()}
					disabled={!request || showOverlay}
				>
					<Text style={styles.buttonText}>Googleでログイン</Text>
				</TouchableOpacity>

				{/* Appleログインボタン（モック） */}
				<TouchableOpacity
					style={[styles.appleButton, showOverlay && styles.disabledButton]}
					onPress={handleAppleLoginMock}
					disabled={showOverlay}
				>
					<Text style={styles.appleButtonText}>Appleでサインイン（モック）</Text>
				</TouchableOpacity>

				{showOverlay && (
					<View style={styles.fullScreenOverlay} pointerEvents='auto'>
						<ActivityIndicator size='large' color='#4cc9f0' />
						<Text style={styles.overlayText}>
							{isNavigating ? 'ホーム画面へ移動中...' : '認証処理中...'}
						</Text>
					</View>
				)}
			</View>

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
		marginBottom: 20,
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
})