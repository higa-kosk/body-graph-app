import { Tabs, useRouter } from 'expo-router'
import {
	Platform,
	StyleSheet,
	Text,
	TouchableOpacity,
	View,
	ViewStyle,
} from 'react-native'
import { BlurView } from 'expo-blur'
import { FontAwesome, Ionicons } from '@expo/vector-icons'
import { removeToken } from '@/services/auth'
import apiClient from '@/services/api'
import { useEffect, useState } from 'react'
import * as SecureStore from 'expo-secure-store'
import AccountMenuModal from '@/components/AccountMenuModal'
import UserNameModal from '@/components/UserNameModal'
import HeightSettingModal from '@/components/HeightSettingModal'

const webFrostedStyle: ViewStyle =
	Platform.OS === 'web'
		? ({
			backgroundColor: 'rgba(11, 19, 43, 0.72)',
			backdropFilter: 'blur(16px)',
			WebkitBackdropFilter: 'blur(16px)',
		} as ViewStyle)
		: {}

function FrostedHeaderBackground() {
	if (Platform.OS === 'web') {
		return <View style={[StyleSheet.absoluteFill, webFrostedStyle]} />
	}


	return (
		<View style={StyleSheet.absoluteFill}>
			<BlurView intensity={45} tint='dark' style={StyleSheet.absoluteFill} />
			<View
				style={[
					StyleSheet.absoluteFill,
					{ backgroundColor: 'rgba(11, 19, 43, 0.7)' },
				]}
			/>
		</View>
	)
}

const generateDefaultUserName = (): string => {
	const randomSixDigits = Math.floor(100000 + Math.random() * 900000)
	return `user_${randomSixDigits}`
}

export default function TabLayout() {
	const router = useRouter()
	const [isLoggedIn, setIsLoggedIn] = useState(false)
	const [menuVisible, setMenuVisible] = useState(false)

	// models.UserのName/Heightに対応した状態
	const [userName, setUserName] = useState<string>(() => generateDefaultUserName())
	const [nameModalVisible, setNameModalVisible] = useState(false)
	const [height, setHeight] = useState<number | null>(null)
	const [heightModalVisible, setHeightModalVisible] = useState(false)

	const fetchUserProfile = async () => {
		try {
			const res = await apiClient.get('/me')
			const user = res.data?.data ?? res.data?.user ?? res.data

			const rawName = (user?.Name ?? user?.name ?? '').trim()
			if (rawName && rawName !== 'Googleユーザー') {
				setUserName(rawName)
			} else {
				setUserName((prev) => (prev.startsWith('user_') ? prev : generateDefaultUserName()))
			}

			const currentHeight = user?.Height ?? user?.height
			if (typeof currentHeight === 'number' && currentHeight > 0) {
				setHeight(currentHeight)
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

	// 名前を設定するモーダルを開く
	const handleOpenNameModal = () => {
		setMenuVisible(false)
		setNameModalVisible(true)
	}

	// 名前設定モーダルでキャンセルした時：アカウントメニューに戻る
	const handleCancelNameModal = () => {
		setNameModalVisible(false)
		setMenuVisible(true)
	}

	// 保存される名前をセットする
	const handleSavedName = (newName: string) => {
		setUserName(newName)
		setNameModalVisible(false)
	}

	// 「身長を設定する」モーダルを開く
	const handleOpenHeightModal = () => {
		setMenuVisible(false)
		setHeightModalVisible(true)
	}

	// 身長設定モーダルでキャンセルした時：アカウントメニューに戻る
	const handleCancelHeightModal = () => {
		setHeightModalVisible(false)
		setMenuVisible(true)
	}

	// 身長（cm / float64）を保存
	const handleSavedHeight = (newHeight: number) => {
		setHeight(newHeight)
		setHeightModalVisible(false)
	}

	return (
		<>
			<Tabs
				screenOptions={{
					headerShown: true,
					headerTransparent: true,
					headerTitleAlign: 'center',
					headerBackground: () => <FrostedHeaderBackground />,
					headerStyle: {
						backgroundColor: 'transparent',
					},
					headerTintColor: '#ffffff',
					headerTitle: () => (
						<Text style={styles.appTitle} numberOfLines={1}>
							Body Graph
						</Text>
					),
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
						tabBarLabel: 'ホーム',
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
						tabBarLabel: '履歴',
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
			<AccountMenuModal
				visible={menuVisible}
				userName={userName}
				height={height}
				onClose={() => setMenuVisible(false)}
				onOpenNameModal={handleOpenNameModal}
				onOpenHeightModal={handleOpenHeightModal}
				onLogout={handleLogout}
			/>

			{/* 名前設定モーダル */}
			<UserNameModal
				visible={nameModalVisible}
				currentName={userName}
				onCancel={handleCancelNameModal}
				onSaved={handleSavedName}
			/>

			{/* 身長設定モーダル */}
			<HeightSettingModal
				visible={heightModalVisible}
				currentHeight={height}
				onCancel={handleCancelHeightModal}
				onSaved={handleSavedHeight}
			/>
		</>
	)
}

const styles = StyleSheet.create({
	appTitle: {
		color: '#48cae4',
		fontSize: 18,
		fontWeight: '800',
		letterSpacing: 0.5,
	},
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
})