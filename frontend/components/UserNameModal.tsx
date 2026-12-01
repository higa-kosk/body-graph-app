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

interface UserNameModalProps {
	visible: boolean
	currentName: string
	onCancel: () => void
	onSaved: (newName: string) => void
}

export default function UserNameModal({
	visible,
	currentName,
	onCancel,
	onSaved,
}: UserNameModalProps) {
	const [nameInput, setNameInput] = useState<string>('')
	const [saving, setSaving] = useState(false) 

	useEffect(() => {
		if (visible) {
			setNameInput(currentName)
		}
	}, [visible, currentName])

	const handleSave = async () => {
		const trimmed = nameInput.trim()
		if (!trimmed) {
			Alert.alert('入力エラー', 'ユーザー名を入力してください')
			return
		}
		if (trimmed.length > 256) {
			Alert.alert('入力エラー', 'ユーザー名は256文字以内で入力してください')
			return
		}

		try {
			setSaving(true)
			await apiClient.put('/me/name', { name: trimmed })
			onSaved(trimmed)
			Alert.alert('保存完了', `ユーザー名を「${trimmed}」に更新しました`)
		} catch (error) {
			console.log('Failed to update user name:', error)
			Alert.alert('エラー', "ユーザー名の保存に失敗しました")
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
				<View style={styles.modalCard}>
					<Text style={styles.modalTitle}>名前を変更する</Text>
					<Text style={styles.modalSub}>表示されるユーザー名を入力してください</Text>

					<View style={styles.inputRow}>
						<TextInput
							style={styles.nameInput}
							placeholder='例： user_123456'
							placeholderTextColor='#8d99ae'
							value={nameInput}
							onChangeText={setNameInput}
							maxLength={256}
							autoFocus
						/>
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
	modalCard: {
		width: '100%',
		maxWidth: 360,
		backgroundColor: '#1c2541',
		borderRadius: 20,
		padding: 22,
		borderWidth: 1,
		borderColor: 'rgba(255, 255, 255, 0.12)',
	},
	modalTitle: {
		fontSize: 18,
		fontWeight: '800',
		color: '#4cc9f0',
		textAlign: 'center',
		marginBottom: 6,
	},
	modalSub: {
		fontSize: 12,
		color: '#8d99ae',
		textAlign: 'center',
		marginBottom: 16,
	},
	inputRow: {
		flexDirection: 'row',
		alignItems: 'center',
		marginBottom: 18,
	},
	nameInput: {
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