import React, { useEffect, useState } from 'react'
import {
	Alert,
	Modal,
	StyleSheet,
	Text,
	TextInput,
	TouchableOpacity,
	View,
} from 'react-native'
import apiClient from '@/services/api'

interface HeightSettingModalProps {
	visible: boolean
	currentHeight: number | null
	onCancel: () => void
	onSaved: (newHeight: number) => void
}

export default function HeightSettingModal({
	visible,
	currentHeight,
	onCancel,
	onSaved,
}: HeightSettingModalProps) {
	const [heightInput, setHeightInput] = useState<string>('')
	const [saving, setSaving] = useState(false)

	useEffect(() => {
		if (visible) {
			setHeightInput(currentHeight !== null ? String(currentHeight) : '')
		}
	}, [visible, currentHeight])

	const handleSave = async () => {
		const parsed = parseFloat(heightInput)
		if (Number.isNaN(parsed) || parsed < 1 || parsed > 280) {
			Alert.alert('入力エラー', '身長（cm）を1～280の範囲で正しく入力してください')
			return
		}

		try {

			setSaving(true)
			await apiClient.put('/me/height', { height: parsed })
			onSaved(parsed)
			Alert.alert('保存完了', `身長を${parsed}cmに更新しました`)

		} catch (error) {

			console.log('Failed to update height:', error)
			Alert.alert('エラー', '身長の保存に失敗しました')

		} finally {

			setSaving(false)

		}
	}

	return (
		<Modal
			visible={visible}
			transparent
			animationType='fade'
			onRequestClose={onCancel}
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
							onPress={onCancel}
							disabled={saving}
						>
							<Text style={styles.cancelBtnText}>キャンセル</Text>
						</TouchableOpacity>
						<TouchableOpacity
							style={[styles.actionBtn, styles.saveBtn]}
							onPress={handleSave}
							disabled={saving}
						>
							<Text style={styles.saveBtnText}>
								{saving ? '保存中...' : '保存する'}
							</Text>
						</TouchableOpacity>
					</View>
				</View>
			</View>
		</Modal>
	)
}

const styles = StyleSheet.create({
	modalBackdrop: {
		flex: 1,
		backgroundColor: 'rgba(0, 0, 0, 0.65)',
		justifyContent: 'center',
		alignItems: 'center',
		padding: 20,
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