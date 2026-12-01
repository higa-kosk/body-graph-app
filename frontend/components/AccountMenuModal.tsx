import React from 'react'
import {
	Modal,
	StyleSheet,
	Text,
	TouchableOpacity,
	TouchableWithoutFeedback,
	View,
} from 'react-native'
import { FontAwesome, Ionicons } from '@expo/vector-icons'

interface AccountMenuModalProps {
	visible: boolean
	userName: string
	height: number | null
	onClose: () => void
	onOpenNameModal: () => void
	onOpenHeightModal: () => void
	onLogout: () => void
}

export default function AccountMenuModal({
	visible,
	userName,
	height,
	onClose,
	onOpenNameModal,
	onOpenHeightModal,
	onLogout,
}: AccountMenuModalProps) {
	return (

		<Modal
			visible={visible}
			transparent
			animationType='fade'
			onRequestClose={onClose}
		>
			<TouchableWithoutFeedback onPress={onClose}>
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
								<TouchableOpacity onPress={onClose}>
									<FontAwesome name='close' size={20} color='#ffffff' />
								</TouchableOpacity>
							</View>

							<View style={styles.divider} />

							{/* 名前を変更する */}
							<TouchableOpacity style={styles.menuItem} onPress={onOpenNameModal}>
								<Ionicons name='create-outline' size={20} color='#ffffff' />
								<Text style={styles.menuItemText}>名前を変更する</Text>
								<Ionicons name='chevron-forward' size={18} color='#8d99ae' />
							</TouchableOpacity>

							{/* 身長を設定する */}
							<TouchableOpacity style={styles.menuItem} onPress={onOpenHeightModal}>
								<Ionicons name='resize-outline' size={20} color='#ffffff' />
								<Text style={styles.menuItemText}>身長を設定する</Text>
								<Ionicons name='chevron-forward' size={18} color='#8d99ae' />
							</TouchableOpacity>

							<View style={styles.divider} />

							<TouchableOpacity style={styles.menuItem} onPress={onLogout}>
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
})