import { test } from 'node:test'
import assert from 'node:assert/strict'
import { notificationsPath, notificationTypeLabel, NOTIFICATION_TYPES, nextPageAfterNotificationAction } from '../src/features/notifications/notifications.js'

test('notificationsPath builds parameterized query cleanly', () => {
  assert.equal(notificationsPath({ page: 1, limit: 20, unreadOnly: false, type: '' }), '/notifications?page=1&limit=20')
  assert.equal(notificationsPath({ page: 2, limit: 10, unreadOnly: true, type: 'DON_THUOC' }), '/notifications?page=2&limit=10&unread_only=true&type=DON_THUOC')
})

test('notificationTypeLabel maps known DB catalog codes and falls back safely', () => {
  assert.equal(NOTIFICATION_TYPES.length, 5)
  assert.equal(notificationTypeLabel('DON_THUOC'), 'Đơn thuốc')
  assert.equal(notificationTypeLabel('KET_QUA_CAN_LAM_SANG'), 'Kết quả cận lâm sàng')
  assert.equal(notificationTypeLabel('CUSTOM_TYPE'), 'CUSTOM_TYPE')
})

test('S3-#21: nextPageAfterNotificationAction decrements on last-item read/delete and resets on read-all', () => {
  assert.equal(nextPageAfterNotificationAction({ page: 3, itemCount: 1, action: 'read', unreadOnly: true }), 2)
  assert.equal(nextPageAfterNotificationAction({ page: 3, itemCount: 1, action: 'read', unreadOnly: false }), 3)
  assert.equal(nextPageAfterNotificationAction({ page: 2, itemCount: 1, action: 'delete', unreadOnly: false }), 1)
  assert.equal(nextPageAfterNotificationAction({ page: 4, itemCount: 5, action: 'read-all', unreadOnly: true }), 1)
})
