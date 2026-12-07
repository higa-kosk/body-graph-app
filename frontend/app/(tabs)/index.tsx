import React, { type ComponentRef, useEffect, useRef, useState } from 'react'
import {
	ActivityIndicator,
	Alert,
	Keyboard,
	KeyboardEvent,
	LayoutChangeEvent,
	Platform,
	ScrollView,
	StyleSheet,
	Text,
	TextInput,
	TouchableOpacity,
	View,
} from 'react-native'
import { useHeaderHeight } from '@react-navigation/elements'
import { AxiosError } from 'axios'
import apiClient from '@/services/api'
import DualAxisChart from '@/components/DualAxisChart'
import BodyCompositionPieChart from '@/components/BodyCompositionPieChart'
import { FontAwesome, Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

type FieldKey = 'weight' | 'bodyFat' | 'steps'

const KEYBOARD_BAR_OFFSET = -80

const PERIOD_TABS = [
	{ days: 7, label: '1週間' },
	{ days: 30, label: '1ヶ月間' },
	{ days: 90, label: '3ヶ月間' },
	{ days: 180, label: '半年間' },
	{ days: 365, label: '1年間' },
]

const getSafeHeaderHeight = (rawHeight: number): number => {
	if (typeof rawHeight === 'number' && !Number.isNaN(rawHeight) && rawHeight > 0) {
		return rawHeight
	}
	return Platform.OS === 'web' ? 56 : 64
}

export default function HomeScreen() {
	let rawHeaderHeight = 0
	try {
		rawHeaderHeight = useHeaderHeight()
	} catch {
		rawHeaderHeight = 0
	}
	const topOffset = Math.min(getSafeHeaderHeight(rawHeaderHeight), 58)
	const insets = useSafeAreaInsets()

	const scrollViewRef = useRef<ComponentRef<typeof ScrollView>>(null)
	const inputYMapRef = useRef<Record<FieldKey, number>>({
		weight: 0,
		bodyFat: 0,
		steps: 0,
	})
	const formCardRef = useRef<ComponentRef<typeof View>>(null)
	const formCardYRef = useRef(0)

	const weightInputRef = useRef<ComponentRef<typeof TextInput>>(null)
	const bodyFatInputRef = useRef<ComponentRef<typeof TextInput>>(null)
	const stepsInputRef = useRef<ComponentRef<typeof TextInput>>(null)

	const [records, setRecords] = useState<any[]>([])
	const [isInitialLoading, setIsInitialLoading] = useState(true)
	const [weight, setWeight] = useState('')
	const [bodyFat, setBodyFat] = useState('')
	const [steps, setSteps] = useState('')

	const [keyboardHeight, setKeyboardHeight] = useState(0)
	const [activeField, setActiveField] = useState<FieldKey | null>(null)

	// 表示する期間の状態保持
	const [periodDays, setPeriodDays] = useState(7)
	const [periodLabel, setPeriodLabel] = useState('1週間')
	const [periodBarHeight, setPeriodBarHeight] = useState(0)

	// キーボード高さ監視と自動スクロール
	useEffect(() => {
		if (Platform.OS === 'web') return

		const handleKeyboardShow = (event: KeyboardEvent) => {
			setKeyboardHeight(event.endCoordinates?.height || 0)
			setTimeout(() => {
				scrollViewRef.current?.scrollToEnd({ animated: true })
			}, 120)
		}

		const handleKeyboardHide = () => {
			setKeyboardHeight(0)
			setActiveField(null)
		}

		const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
		const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'

		const showSub = Keyboard.addListener(showEvent, handleKeyboardShow)
		const hideSub = Keyboard.addListener(hideEvent, handleKeyboardHide)

		return () => {
			showSub.remove()
			hideSub.remove()
		}
	}, [])

	const getInputRef = (field: FieldKey) => {
		if (field === 'weight') return weightInputRef.current
		if (field === 'bodyFat') return bodyFatInputRef.current
		return stepsInputRef.current
	}

	// 入力欄がヘッダー・期間タブの下に見えやすい位置へ収まる様スクロール
	const scrollToInputArea = (field?: FieldKey) => {
		const targetField = field ?? activeField
		if (!targetField || !scrollViewRef.current) return

		setTimeout(() => {
			// formCardのy+各inputの相対y（formCard内でのy）
			const targetYInScroll = formCardYRef.current + inputYMapRef.current[targetField]
			const desiredTop = contentTopPadding + 16
			const extraOffset = targetField === 'bodyFat' ? 20 : targetField === 'steps' ? 40 : 0
			const nextScrollY = Math.max(0, targetYInScroll - desiredTop + extraOffset)

			console.log('【scrollToInputArea】', {
				field: targetField,
				formCardY: formCardYRef.current,
				inputY: inputYMapRef.current[targetField],
				contentTopPadding,
				nextScrollY,
			})

			scrollViewRef.current?.scrollTo({ y: nextScrollY, animated: true })
		}, 180)
	}

	const focusField = (field: FieldKey) => {
		setActiveField(field)
		if (field === 'weight') {
			weightInputRef.current?.focus()
		} else if (field === 'bodyFat') {
			bodyFatInputRef.current?.focus()
		} else {
			stepsInputRef.current?.focus()
		}
		scrollToInputArea()
	}

	const handlePrevField = () => {
		if (activeField === 'steps') {
			focusField('bodyFat')
		} else if (activeField === 'bodyFat') {
			focusField('weight')
		}
	}

	const handleNextField = () => {
		if (activeField === 'weight') {
			focusField('bodyFat')
		} else if (activeField === 'bodyFat') {
			focusField('steps')
		} else {
			Keyboard.dismiss()
		}
	}

	const handleCompleteInput = () => {
		setActiveField(null)
		Keyboard.dismiss()
	}

	// 期間指定で記録データを取得する関数
	const fetchRecords = async (days: number) => {

		try {

			const endDate = new Date().toISOString().split('T')[0]
			const startDateObj = new Date()
			startDateObj.setDate(startDateObj.getDate() - days)
			const startDate = startDateObj.toISOString().split('T')[0]

			const response = await apiClient.get(`/records?start_date=${startDate}&end_date=${endDate}`)

			// 日付昇順にソートしておく
			const sortedData = (response.data.data || []).sort(
				(a: any, b: any) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime()
			)
			setRecords(sortedData)

		} catch (error) {

			const aError = error as AxiosError

			console.log('【Axios Request URL】:', `${aError.config?.baseURL || ''}${aError.config?.url || ''}`)
			console.log('【Error Message】:', aError.message)

			if (aError.response) {
				console.log('【Server Status】:', aError.response.status)
				console.log('【Server Data】:', aError.response.data)
			}
			console.error('Failed to fetch records', error)
		} finally {
			setIsInitialLoading(false)
		}
	}

	useEffect(() => {
		fetchRecords(periodDays)
	}, [periodDays])

	const handlePeriodChange = (days: number, label: string) => {
		setPeriodDays(days)
		setPeriodLabel(label)
	}

	const handlePeriodBarLayout = (event: LayoutChangeEvent) => {
		const h = event.nativeEvent.layout.height
		if (h > 0 && h !== periodBarHeight) {
			setPeriodBarHeight(h)
		}
	}

	const contentTopPadding = periodBarHeight > 0 ? periodBarHeight + 8 : topOffset + 56
	const scrollBottomPadding = keyboardHeight > 0 ? keyboardHeight + 56 : 32

	// データを新規に記録・保存する関数
	const handleSaveRecord = async () => {
		if (!weight) {
			Alert.alert('エラー', '体重を入力してください')
			return
		}

		try {
			handleCompleteInput()
			const payload = {
				recorded_at: new Date().toISOString(),
				weight: parseFloat(weight),
				body_fat: bodyFat ? parseFloat(bodyFat) : 0,
				steps: steps ? parseInt(steps, 10) : 0,
				source: 'manual',
			}

			await apiClient.post('/records', payload)

			Alert.alert('成功', '記録を保存しました')
			setWeight('')
			setBodyFat('')
			setSteps('')
			fetchRecords(periodDays) // グラフを再読み込み

		} catch (error) {
			console.error('Failed to save record', error)
			Alert.alert('エラー', '保存に失敗しました')
		}
	}

	// グラフ・パイチャート用データの集計
	const weights = records.map((r) => r.weight).filter((v) => typeof v === 'number')
	const bodyFats = records.map((r) => r.body_fat).filter((v) => typeof v === 'number')

	const avgWeightNum = weights.length > 0 ? weights.reduce((a, b) => a + b, 0) / weights.length : 0
	const avgBodyFatNum = bodyFats.length > 0 ? bodyFats.reduce((a, b) => a + b, 0) / bodyFats.length : 0
	const avgWeightDisplay = weights.length > 0 ? avgWeightNum.toFixed(1) : '-'

	const canGoPrev = activeField === 'bodyFat' || activeField === 'steps'
	const canGoNext = activeField === 'weight' || activeField === 'bodyFat'

	if (isInitialLoading) {
		return (
			<View style={[styles.screen, styles.loadingContainer]}>
				<ActivityIndicator size='large' color='#48cae4' />
				<Text style={styles.loadingText}>データを読み込み中...</Text>
			</View>
		)
	}

	return (

		<View style={styles.screen}>
			{/* --- タイトル直下の期間選択 pills */}
			<View
				pointerEvents='box-none'
				style={[styles.periodTabsWrapper, { paddingTop: topOffset + 8 }]}
				onLayout={handlePeriodBarLayout}
			>
				<View 
					style={[
						styles.periodTabs, 
						Platform.OS === 'web' ? styles.contentContainer : { marginTop: insets.top },
					]}
				>
					{PERIOD_TABS.map((tab) => (
						<TouchableOpacity
							key={tab.days}
							style={[styles.periodBtn, periodDays === tab.days && styles.periodBtnActive]}
							onPress={() => {
								handlePeriodChange(tab.days, tab.label)
							}}
						>
							<Text style={[styles.periodBtnText, periodDays === tab.days && styles.periodBtnTextActive]}>
								{tab.label}
							</Text>
						</TouchableOpacity>
					))}
				</View>
			</View>

			<ScrollView
				ref={scrollViewRef}
				style={styles.scroll}
				contentContainerStyle={[
					styles.scrollContent,
					{ paddingTop: contentTopPadding, paddingBottom: scrollBottomPadding },
				]}
				keyboardShouldPersistTaps='handled'
				showsVerticalScrollIndicator={false}
			>
				{/* --- 1. 折れ線グラフカード --- */}
				<View style={[styles.card, styles.contentContainer]}>
					<View style={styles.cardHeader}>
						<Text style={styles.cardTitle}>記録の履歴</Text>
						<Text style={styles.subText}>
							{periodLabel}の平均値{'\n'}
							<Text style={{ color: '#ffd166', fontWeight: 'normal' }}>体重 {avgWeightDisplay}kg</Text>
							{'\n'}
							<Text style={{ color: '#ffffff', fontWeight: 'normal' }}>体脂肪率 {avgBodyFatNum.toFixed(1)}%</Text>
						</Text>
					</View>

					<DualAxisChart records={records} showWeight={true} showBodyFat={true} showSteps={true} />
				</View>

				{/* --- 2. 体組成カード（選択期間の平均値） --- */}
				<View style={[styles.card, styles.contentContainer]}>
					<View style={styles.cardHeader}>
						<Text style={styles.cardTitle}>体組成</Text>
						<Text style={styles.subText}>{`${periodLabel}の平均値`}</Text>
					</View>

					<BodyCompositionPieChart weight={avgWeightNum} bodyFatPercentage={avgBodyFatNum} />
				</View>

				{/* --- 3. データ入力フォーム */}
				<View 
					ref={formCardRef}
					style={[styles.formCard, styles.contentContainer]}
					onLayout={(e) => {
						formCardYRef.current = e.nativeEvent.layout.y
					}}
				>
					<Text style={styles.formTitle}>
						<FontAwesome name='pencil-square' size={16} color='#ffd166' /> 本日の記録を追加
					</Text>
					<TextInput
						ref={weightInputRef}
						style={styles.input}
						onLayout={(e) => {
							inputYMapRef.current.weight = e.nativeEvent.layout.y
						}}
						placeholder='体重（kg） 例： 54.2'
						keyboardType='numeric'
						value={weight}
						onChangeText={setWeight}
						onFocus={() => {
							setActiveField('weight')
							scrollToInputArea()
						}}
						onSubmitEditing={() => focusField('bodyFat')}
						placeholderTextColor='#a0a0a0'
					/>
					<TextInput
						ref={bodyFatInputRef}
						style={styles.input}
						onLayout={(e) => {
							inputYMapRef.current.weight = e.nativeEvent.layout.y
						}}
						placeholder='体脂肪率（%） 例： 18.0'
						keyboardType='numeric'
						value={bodyFat}
						onChangeText={setBodyFat}
						onFocus={() => {
							setActiveField('bodyFat')
							scrollToInputArea()
						}}
						onSubmitEditing={() => focusField('steps')}
						placeholderTextColor='#a0a0a0'
					/>
					<TextInput
						ref={stepsInputRef}
						style={styles.input}
						onLayout={(e) => {
							inputYMapRef.current.weight = e.nativeEvent.layout.y
						}}
						placeholder='歩数 例： 7500'
						keyboardType='numeric'
						value={steps}
						onChangeText={setSteps}
						onFocus={() => {
							setActiveField('steps')
							scrollToInputArea()
						}}
						onSubmitEditing={handleCompleteInput}
						placeholderTextColor='#a0a0a0'
					/>

					<TouchableOpacity style={styles.saveButton} onPress={handleSaveRecord}>
						<Text style={styles.saveButtonText}>記録を保存する</Text>
					</TouchableOpacity>
				</View>
			</ScrollView>

			{/* 画面基準でキーボード直上にピタッと合わせるバー（^ / v / ✓） */}
			{Platform.OS !== 'web' && keyboardHeight > 0 && (
				<View 
					style={[
							styles.keyboardToolbar, 
							{ bottom: Math.max(0, keyboardHeight + KEYBOARD_BAR_OFFSET) },
						]}
				>
					<View style={styles.navArrows}>
						<TouchableOpacity
							style={styles.arrowBtn} 
							onPress={handlePrevField}
							disabled={!canGoPrev}
							accessibilityLabel='前の項目へ'
							>
								<Ionicons
									name='chevron-up'
									size={20}
									color={canGoPrev ? '#e6edf3' : 'rgba(230, 237, 243, 0.28)'} 
								/>
						</TouchableOpacity>

						<TouchableOpacity
							style={styles.arrowBtn}
							onPress={handleNextField}
							disabled={!canGoNext}
							accessibilityLabel='次の項目へ'
						>
							<Ionicons 
								name='chevron-down' 
								size={20} 
								color={canGoNext ? '#e6edf3' : 'rgba(230, 237, 243, 0.28)'} 
							/>
						</TouchableOpacity>
					</View>

					<TouchableOpacity
						style={styles.doneCheckBtn}
						onPress={handleCompleteInput}
						accessibilityLabel='入力完了'
					>
						<Ionicons name='checkmark' size={22} color='#e6edf3' />
					</TouchableOpacity>
				</View>
			)}
		</View>
	)
}

const styles = StyleSheet.create({
	screen: {
		flex: 1,
		backgroundColor: '#0b132b',
	},
	scroll: {
		flex: 1,
	},
	scrollContent: {
		paddingHorizontal: 16,
		paddingBottom: 32,
	},
	contentContainer: {
		width: '100%',
		maxWidth: 600,
		alignSelf: 'center',
	},
	periodTabsWrapper: {
		position: 'absolute',
		top: 0,
		left: 0,
		right: 0,
		zIndex: 10,
		backgroundColor: 'transparent',
		paddingHorizontal: 16,
		paddingBottom: 10,
	},
	periodTabs: {
		flexDirection: 'row',
		backgroundColor: 'rgba(255, 255, 255, 0.08)',
		borderRadius: 20,
		padding: 4,
	},
	periodBtn: {
		flex: 1,
		paddingVertical: 6,
		borderRadius: 16,
		alignItems: 'center',
	},
	periodBtnActive: {
		backgroundColor: '#4cc9f0',
		shadowColor: '#000',
		shadowOffset: { width: 0, height: 2 },
		shadowOpacity: 0.15,
		shadowRadius: 3,
		elevation: 2,
	},
	periodBtnText: {
		color: 'rgba(255, 255, 255, 0.7)',
		fontSize: 12,
		fontWeight: '700',
	},
	periodBtnTextActive: {
		color: '#0b132b',
		fontWeight: '800',
	},
	card: {
		backgroundColor: '#0096c7',
		borderRadius: 28,
		padding: 20,
		marginBottom: 16,
		shadowColor: '#00b4d8',
		shadowOffset: { width: 0, height: 6 },
		shadowOpacity: 0.35,
		shadowRadius: 10,
		elevation: 8,
	},
	cardHeader: {
		flexDirection: 'row',
		justifyContent: 'space-between',
		alignItems: 'flex-start',
		marginBottom: 12,
	},
	cardTitle: {
		fontSize: 20,
		fontWeight: '800',
		color: '#ffffff',
		letterSpacing: 0.5,
	},
	subText: {
		fontSize: 14,
		color: '#ffffff',
		fontWeight: '700',
		textAlign: 'right',
	},
	formCard: {
		backgroundColor: '#ffffff',
		borderRadius: 28,
		padding: 22,
		marginBottom: 16,
		overflow: 'hidden',
		shadowColor: '#000',
		shadowOffset: { width: 0, height: 4 },
		shadowOpacity: 0.15,
		shadowRadius: 8,
		elevation: 5,
	},
	formTitle: {
		fontSize: 17,
		fontWeight: '800',
		color: '#121214',
		marginBottom: 14,
	},
	input: {
		borderWidth: 1.5,
		borderColor: '#e0e0e0',
		borderRadius: 14,
		padding: 12,
		marginBottom: 12,
		fontSize: 15,
		backgroundColor: '#fcfcfc',
		color: '#333',
	},
	saveButton: {
		backgroundColor: '#48cae4',
		padding: 14,
		borderRadius: 14,
		alignItems: 'center',
		shadowColor: '#48cae4',
		shadowOffset: { width: 0, height: 4 },
		shadowOpacity: 0.3,
		shadowRadius: 5,
		elevation: 3,
	},
	saveButtonText: {
		color: '#ffffff',
		fontSize: 16,
		fontWeight: '800',
		letterSpacing: 0.5,
	},
	loadingContainer: {
		...StyleSheet.absoluteFill,
		justifyContent: 'center',
		alignItems: 'center',
		zIndex: 999,
	},
	loadingText: {
		marginTop: 14,
		color: '#e0fbfc',
		fontSize: 14,
		fontWeight: '600',
	},
	keyboardToolbar: {
		position: 'absolute',
		left: 0,
		right: 0,
		height: 44,
		backgroundColor: '#161f38',
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: 'rgba(255, 255, 255, 0.16)',
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-between',
		paddingHorizontal: 14,
		zIndex: 200,
	},
	navArrows: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 14,
	},
	arrowBtn: {
		padding: 6,
	},
	doneCheckBtn: {
		padding: 6,
	},
})