import { Tabs, useRouter } from 'expo-router'
import {
	TouchableOpacity, 
	StyleSheet, 
	View, 
	Text,
	Modal,
	TextInput,
	TouchableWithoutFeedback,
	Alert,
	Platform,
} from 'react-native'
import { FontAwesome, Ionicons } from '@expo/vector-icons'
import { removeToken } from '@/services/auth'
import apiClient from '@/services/api'
import { useEffect, useState } from 'react'
import * as SecureStore from 'expo-secure-store'

export default function TabLayout() {
	const router = useRouter()
	const [isLoggedIn, setIsLoggedIn] = useState(false)
	const [menuVisible, setMenuVisible] = useState(false)
	const [heightModalVisible, setHeightModalVisible] = useState(false)

	// models.UserのName/Heightに対応した状態
	const [userName, setUserName] = useState<string>('ユーザー')
	const [height, setHeight] = useState<number | null>(null)
	const [heightInput, setHeightInput] = useState<string>('')
	const [savingHeight, setSavingHeight] = useState(false)

	const fetchUserProfile = async () => {
		try {
			const res = await apiClient.get('/me')
			const user = res.data?.data ?? res.data?.user ?? res.data
			if (user?.Name || user?.name) {
				setUserName(user.Name ?? user.name)
			}
			const currentHeight = user?.Height ?? user?.height
			if (typeof currentHeight === 'number' && currentHeight > 0) {
				setHeight(currentHeight)
				setHeightInput(String(currentHeight))
			} 
		} catch (error) {
			console.log('Failed to fetch user profile:', error)
		}
	}

	// マウント時やフォーカス時にログイン状態（トークンの有無）をチェック
	useEffect(() => {
		const checkLoginStatus = async () => {
			let token: string | null = null
			if (Platform.OS === 'web') {
				token = localStorage.getItem('jwt_token')
			} else {
				token = await SecureStore.getItemAsync('jwt_token')
			}
			const loggedIn = !!token
			setIsLoggedIn(loggedIn)
			if (loggedIn) {
				await fetchUserProfile()
			}
		}
		checkLoginStatus()
	}, [])

	// アイコン押下時：ログイン中ならメニュー表示、未ログインならログイン画面へ
	const handleIconPress = async () => {
		if (isLoggedIn) {
			await fetchUserProfile()
			setMenuVisible(true)
		} else {
			router.replace('/login')
		}
	}

	// ログアウトアクション
	const handleLogout = async () => {
		setMenuVisible(false)
		// トークンを削除
		await removeToken()
		setIsLoggedIn(false)
		setUserName('ユーザー')
		setHeight(null)
		router.replace('/login')
	}

	// 「身長を設定する」モーダルを開く
	const handleOpenHeightModal = () => {
		setMenuVisible(false)
		setHeightInput(height !== null ? String(height) : '')
		setHeightModalVisible(true)
	}

	// 身長設定モーダルでキャンセルした時：アカウントメニューに戻る
	const handleCancelHeightModal = () => {
		setHeightModalVisible(false)
		setMenuVisible(true)
	}

	// 身長（cm / float64）を保存
	const handleSaveHeight = async () => {
		const parsed = parseFloat(heightInput)
		if (Number.isNaN(parsed) || parsed < 1 || parsed > 280) {
			Alert.alert('入力エラー', '身長（cm）を1～280の範囲で正しく入力してください')
			return
		}

		try {

			setSavingHeight(true)
			await apiClient.put('/me/height', { height: parsed })
			setHeight(parsed)
			setHeightModalVisible(false)
			Alert.alert('保存完了', `身長を${parsed}cmに更新しました`)

		} catch (error) {
			
			console.log('Failed to update height:', error)
			Alert.alert('エラー', '身長の保存に失敗しました')

		} finally {
			setSavingHeight(false)
		}
	}

	return (
		<>
			<Tabs 
				screenOptions={{ 
					headerShown: true,
					headerStyle: {
						backgroundColor: '#0b132b',
					},
					headerTintColor: '#ffffff',
					headerTitleStyle: {
						fontWeight: 'bold',
					},
					// 状態に応じてアイコンを動的に切り替える
					headerRight: () => (
						<View style={styles.buttonsWrapper}>
							<TouchableOpacity
								style={styles.iconButton}
								onPress={handleIconPress}
								activeOpacity={0.75}
							>
								<FontAwesome
									name={isLoggedIn ? 'user' : 'lock'}
									size={20}
									color={isLoggedIn ? '#4cc9f0' : '#ffd166'}
								/>
								<Text
									style={
										isLoggedIn ? styles.logoutButtonText : styles.loginButtonText
									}
								>
									{isLoggedIn ? 'アカウント' : 'ログイン'}
								</Text>
							</TouchableOpacity>
						</View>
					),
				}}
			>
				<Tabs.Screen
					name='index'
					options={{
						title: 'ホーム',
						tabBarIcon: ({ color, focused, size }) => {
							const iconColor = typeof color === 'string' ? color : '#8d99ae'
							return (
								<Ionicons
									name={focused ? 'stats-chart' : 'stats-chart-outline'}
									size={size ?? 22}
									color={iconColor}
								/>
							)
						},
					}}
				/>
				<Tabs.Screen
					name='history'
					options={{
						title: '履歴',
						tabBarIcon: ({ color, focused, size }) => {
							const iconColor = typeof color === 'string' ? color : '#8d99ae'
							return (
								<Ionicons
									name={focused ? 'time' : 'time-outline'}
									size={size ?? 22}
									color={iconColor}
								/>
							)
						},
					}}
				/>
			</Tabs>

			{/* アカウントメニューモーダル */}
			<Modal
				visible={menuVisible}
				transparent
				animationType='fade'
				onRequestClose={() => setMenuVisible(false)}
			>
				<TouchableWithoutFeedback onPress={() => setMenuVisible(false)}>
					<View style={styles.modalBackdrop}>
						<TouchableWithoutFeedback onPress={() => {}}>
							<View style={styles.menuCard}>
								{/* 1. ログイン中のユーザー名 */}
								<View style={styles.userHeader}>
									<FontAwesome name='user-circle' size={32} color='#4cc9f0' />
									<View style={styles.userMeta}>
										<Text style={styles.userCaption}>ログイン中のユーザー</Text>
										<Text style={styles.userNameText} numberOfLines={1}>
											{userName}
										</Text>
										{height !== null && (
											<Text style={styles.heightBadge}>現在の身長： {height}cm</Text>
										)}
									</View>
								</View>

								<View style={styles.divider} />

								{/* 2. 身長を設定する */}
								<TouchableOpacity
									style={styles.menuItem}
									onPress={handleOpenHeightModal}
>
									<Ionicons name='resize-outline' size={20} color='#ffffff' />
									<Text style={styles.menuItemText}>身長を設定する</Text>
									<Ionicons name='chevron-forward' size={18} color='#8d99ae' />
								</TouchableOpacity>

								<View style={styles.divider} />

								<TouchableOpacity style={styles.menuItem} onPress={handleLogout}>
									<Ionicons name='log-out-outline' size={20} color='#ff6b6b' />
									<Text style={[styles.menuItemText, styles.logoutText]}>
										ログアウト
									</Text>
								</TouchableOpacity>
							</View>
						</TouchableWithoutFeedback>
					</View>
				</TouchableWithoutFeedback>
			</Modal>

			{/* 身長設定モーダル */}
			<Modal
				visible={heightModalVisible}
				transparent
				animationType='fade'
				onRequestClose={handleCancelHeightModal}
			>
				<View style={styles.modalBackdrop}>
					<View style={styles.heightModalCard}>
						<Text style={styles.heightModalTitle}>身長を設定する</Text>
						<Text style={styles.heightModalSub}>身長（cm）を入力してください</Text>

						<View style={styles.inputRow}>
							<TextInput
								style={styles.heightInput}
								placeholder='例： 170.0'
								placeholderTextColor='#8d99ae'
								keyboardType='numeric'
								value={heightInput}
								onChangeText={setHeightInput}
							/>
							<Text style={styles.unitLabel}>cm</Text>
						</View>

						<View style={styles.modalActions}>
							<TouchableOpacity
								style={[styles.actionBtn, styles.cancelBtn]}
								onPress={handleCancelHeightModal}
								disabled={savingHeight}
							>
								<Text style={styles.cancelBtnText}>キャンセル</Text>
							</TouchableOpacity>
							<TouchableOpacity
							style={[styles.actionBtn, styles.saveBtn]}
							onPress={handleSaveHeight}
							disabled={savingHeight}
							>
								<Text style={styles.saveBtnText}>
									{savingHeight ? '保存中...' : '保存する'}
								</Text>
							</TouchableOpacity>
						</View>
					</View>
				</View>
			</Modal>
		</>
	)
}

const styles = StyleSheet.create({
	buttonsWrapper: {
		flexDirection: 'row',
		alignItems: 'center',
		marginRight: 16,
	},
	iconButton: {
		alignItems: 'center',
		justifyContent: 'center',
		paddingVertical: 4,
		paddingHorizontal: 8,
		gap: 2,
	},
	logoutButtonText: {
		textAlign: 'center',
		color: '#4cc9f0',
		fontSize: 11,
		fontWeight: 'bold',
	},
	loginButtonText: {
		textAlign: 'center',
		color: '#ffd166',
		fontSize: 11,
		fontWeight: 'bold',
	},
	modalBackdrop: {
		flex: 1,
		backgroundColor: 'rgba(0, 0, 0, 0.65)',
		justifyContent: 'center',
		alignItems: 'center',
		padding: 20,
	},
	menuCard: {
		width: '100%',
		maxWidth: 340,
		backgroundColor: '#1c2541',
		borderRadius: 20,
		padding: 16,
		borderWidth: 1,
		borderColor: 'rgba(255, 255, 255, 0.12)',
	},
	userHeader: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 12,
		paddingVertical: 4,
	},
	userMeta: {
		flex: 1,
	},
	userCaption: {
		fontSize: 11,
		color: '#8d99ae',
		fontWeight: '700',
	},
	userNameText: {
		fontSize: 16,
		color: '#ffffff',
		fontWeight: '800',
		marginTop: 2,
	},
	heightBadge: {
		fontSize: 12,
		color: '#4cc9f0',
		fontWeight: '600',
		marginTop: 2,
	},
	divider: {
		height: 1,
		backgroundColor: 'rgba(255, 255, 255, 0.1)',
		marginVertical: 10,
	},
	menuItem: {
		flexDirection: 'row',
		alignItems: 'center',
		paddingVertical: 10,
		paddingHorizontal: 6,
		gap: 10,
	},
	menuItemText: {
		flex: 1,
		fontSize: 15,
		color: '#ffffff',
		fontWeight: '600',
	},
	logoutText: {
		color: '#ff6b6b',
	},
	heightModalCard: {
		width: '100%',
		maxWidth: 360,
		backgroundColor: '#1c2541',
		borderRadius: 20,
		padding: 22,
		borderWidth: 1,
		borderColor: 'rgba(255, 255, 255, 0.12)',
	},
	heightModalTitle: {
		fontSize: 18,
		fontWeight: '800',
		color: '#4cc9f0',
		textAlign: 'center',
		marginBottom: 6,
	},
	heightModalSub: {
		fontSize: 12,
		color: '#8d99ae',
		textAlign: 'center',
		marginBottom: 16,
	},
	inputRow: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 8,
		marginBottom: 18,
	},
	heightInput: {
		flex: 1,
		borderWidth: 1.5,
		borderColor: 'rgba(255, 255, 255, 0.2)',
		borderRadius: 12,
		paddingHorizontal: 14,
		paddingVertical: 10,
		fontSize: 16,
		color: '#ffffff',
		backgroundColor: '#0b132b',
	},
	unitLabel: {
		fontSize: 15,
		color: '#ffffff',
		fontWeight: '700',
	},
	modalActions: {
		flexDirection: 'row',
		gap: 10,
	},
	actionBtn: {
		flex: 1,
		paddingVertical: 12,
		borderRadius: 12,
		alignItems: 'center',
	},
	cancelBtn: {
		backgroundColor: 'rgba(255, 255, 255, 0.08)',
	},
	cancelBtnText: {
		color: '#8d99ae',
		fontWeight: '700',
	},
	saveBtn: {
		backgroundColor: '#4cc9f0',
	},
	saveBtnText: {
		color: '#0b132b',
		fontWeight: '800',
	},
})