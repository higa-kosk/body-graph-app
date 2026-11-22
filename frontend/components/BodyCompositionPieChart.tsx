import React from 'react'
import { View, Text, StyleSheet } from 'react-native'
import Svg, { Path, G } from 'react-native-svg'

// 円グラフ（Current body composition）
export interface PieChartProps {
	weight: number
	bodyFatPercentage: number
}

export default function BodyCompositionPieChart({ weight, bodyFatPercentage }: PieChartProps) {
	if (!weight || weight <= 0) {
		return (
			<View style={styles.pieEmpty}>
				<Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 13 }}>データを入力してください</Text>
			</View>
		)
	}

	const bodyFatKg = (weight * (bodyFatPercentage || 0)) / 100
	const leanMass = weight - bodyFatKg
	const muscleMassKg = leanMass * 0.65
	const othersKg = leanMass * 0.35

	const size = 150
	const center = size / 2
	const radius = 65

	const getCoordinatesForPercent = (percent: number) => {
		const x = center + radius * Math.cos(2 * Math.PI * percent)
		const y = center + radius * Math.sin(2 * Math.PI * percent)
		return [x, y]
	}

	const slices = [
		{ percent: muscleMassKg / weight, color: '#48cae4', label: 'Muscle', value: muscleMassKg },
		{ percent: bodyFatKg / weight, color: '#ffd166', label: 'Body fat', value: bodyFatKg },
		{ percent: othersKg / weight, color: '#90e0ef', label: 'Others', value: othersKg },
	]

	let cumulativePercent = 0

	return (
		<View style={styles.pieContainer}>

			<Svg width={size} height={size}>
				<G transform={`rotate(-90 ${center} ${center})`}>
					{slices
						.filter((slice) => slice.percent > 0)
						.map((slice, i) => {
						const [startX, startY] = getCoordinatesForPercent(cumulativePercent)
						cumulativePercent += slice.percent
						const [endX, endY] = getCoordinatesForPercent(cumulativePercent)
						const largeArcFlag = slice.percent > 0.5 ? 1 : 0

						const pathData = [
							`M ${center} ${center}`,
							`L ${startX} ${startY}`,
							`A ${radius} ${radius} 0 ${largeArcFlag} 1 ${endX} ${endY}`,
							'Z',
						].join(' ')

						return <Path key={i} d={pathData} fill={slice.color} stroke='#0096c7' strokeWidth='1.5' />
					})}
				</G>
			</Svg>

			<View style={styles.pieLegend}>
				{slices.map((s, i) => (
					<View key={i} style={styles.legendItem}>
						<View style={[styles.colorBox, { backgroundColor: s.color }]} />
						<Text style={styles.legendText}>
							{s.label}: <Text style={{ fontWeight: 'bold' }}>{s.value.toFixed(1)}kg</Text>
						</Text>
					</View>
				))}
			</View>
		</View>
	)
}

const styles = StyleSheet.create({
	pieContainer: {
		flexDirection: 'row',
		alignItems: 'center',
		justifyContent: 'space-around',
		width: '100%',
		paddingHorizontal: 4,
	},
	pieEmpty: {
		height: 120,
		justifyContent: 'center',
		alignItems: 'center',
	},
	pieLegend: {
		justifyContent: 'center',
		gap: 8,
		paddingLeft: 8,
	},
	legendItem: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 8,
	},
	colorBox: {
		width: 14,
		height: 14,
		borderRadius: 7,
	},
	legendText: {
		color: '#ffffff',
		fontSize: 13,
		fontWeight: '500',
	},
})