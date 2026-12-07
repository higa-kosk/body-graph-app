import React, { useEffect, useState } from 'react'
import { 
	ActivityIndicator, 
	FlatList, 
	LayoutChangeEvent, 
	Platform,
	StyleSheet, 
	Text, 
	TouchableOpacity, 
	View 
} from 'react-native'
import { useHeaderHeight } from '@react-navigation/elements'
import { AxiosError } from 'axios'
import apiClient from '@/services/api'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

interface RecordItem {
	id: number
	weight: number
	body_fat: number
	steps: number
	created_at: string
	recorded_at?: string
}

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

export default function HistoryScreen() {

	let rawHeaderHeight = 0
	try {
		rawHeaderHeight = useHeaderHeight()
	} catch {
		rawHeaderHeight = 0
	}
	const topOffset = Math.min(getSafeHeaderHeight(rawHeaderHeight), 58)
	const insets = useSafeAreaInsets()

	const [records, setRecords] = useState<RecordItem[]>([])
	const [isInitialLoading, setIsInitialLoading] = useState(true)
	const [periodDays, setPeriodDays] = useState(7)
	const [periodLabel, setPeriodLabel] = useState('1週間')
	const [periodBarHeight, setPeriodBarHeight] = useState(0)

	const fetchRecords = async (days: number) => {

		try {

			const endDate = new Date().toISOString().split('T')[0]
			const startDateObj = new Date()
			startDateObj.setDate(startDateObj.getDate() - days)
			const startDate = startDateObj.toISOString().split('T')[0]

			const response = await apiClient.get(`/records?start_date=${startDate}&end_date=${endDate}`)

			// 日付降順にソートしておく
			const sortedData = (response.data?.data || []).sort(
				(a: RecordItem, b: RecordItem) => new Date(b.recorded_at ?? b.created_at).getTime() - new Date(a.recorded_at ?? a.created_at).getTime()
			)
			setRecords(sortedData)

		} catch (error) {

			const aError = error as AxiosError
			console.log('【Axios Request URL】：', `${aError.config?.baseURL || ''}${aError.config?.url || ''}`)
			console.log('【Error Message】：', aError.message)
			if (aError.response) {
				console.log('【Server Status】:', aError.response.status)
				console.log('【Server Data】:', aError.response.data)
			}
			console.error('Failed to fetch records:', error)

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
			{/* --- ヘッダー直下の固定期間選択 pills --- */}
			<View
				pointerEvents='box-none'
				style={[styles.periodTabsWrapper, { paddingTop: topOffset + 8 }]}
				onLayout={handlePeriodBarLayout}
			>
				<View style={[
					styles.periodTabs, 
					Platform.OS === 'web' ? styles.contentContainer : { marginTop: insets.top},
					]}
				>
					{PERIOD_TABS.map((tab) => (
						<TouchableOpacity
							key={tab.days}
							style={[styles.periodBtn, periodDays === tab.days && styles.periodBtnActive]}
							onPress={() => handlePeriodChange(tab.days, tab.label)}
						>
							<Text style={[styles.periodBtnText, periodDays === tab.days && styles.periodBtnTextActive]}>
								{tab.label}
							</Text>
						</TouchableOpacity>
					))}
				</View>
			</View>

			<FlatList
				data={records}
				style={styles.scroll}
				
				contentContainerStyle={[
					styles.scrollContent,
					{ paddingTop: contentTopPadding },
				]}
				keyExtractor={(item, index) => item?.id ? item.id.toString() : index.toString()}
				renderItem={({ item }) => (
					<View style={[styles.card, styles.contentContainer]}>
						<View style={styles.dateContainer}>
							<Text style={styles.dateText}>{new Date(item.created_at).toLocaleString()}</Text>
						</View>
						<View style={styles.row}>
							<Text style={styles.label}>
								体重： <Text style={styles.valueYellow}>{item.weight} kg</Text>
							</Text>
							<Text style={styles.label}>
								体脂肪率： <Text style={styles.valueWhite}>{item.body_fat.toFixed(1)} %</Text>
							</Text>
						</View>
						<View style={styles.row}>
							<Text style={styles.label}>
								歩数： <Text style={styles.valueWhite}>{item.steps} 歩</Text>
							</Text>
						</View>
					</View>
				)}
				ListEmptyComponent={
					<Text style={styles.emptyText}>{periodLabel}の記録はありません</Text>
				}
			/>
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
		backgroundColor: '#1c2541',
		borderRadius: 12,
		padding: 16,
		marginBottom: 16,
		borderWidth: 1,
		borderColor: 'rgba(255, 255, 255, 0.1)',
	},
	dateContainer: {
		borderBottomWidth: 1,
		borderBottomColor: 'rgba(255, 255, 255, 0.1)',
		paddingBottom: 8,
		marginBottom: 8,
	},
	dateText: {
		color: '#8d99ae',
		fontSize: 12,
	},
	row: {
		flexDirection: 'row',
		justifyContent: 'space-between',
		marginVertical: 4,
	},
	label: {
		color: '#ffffff',
		fontSize: 14,
	},
	valueYellow: {
		color: '#ffd166',
		fontWeight: 'bold',
	},
	valueWhite: {
		color: '#ffffff',
		fontWeight: 'bold',
	},
	emptyText: {
		color: '#8d99ae',
		textAlign: 'center',
		marginTop: 40,
		fontSize: 14,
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
})