import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { getApiErrorMessage, notificationApi } from '../services/api.js'
import usePeerLendSocket from '../hooks/usePeerLendSocket.js'
import translateApiMessage from '../utils/translateApiMessage.js'
import './NotificationBell.css'

const timestampFormatter = new Intl.DateTimeFormat('te-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
})

function formatTimestamp(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : timestampFormatter.format(date)
}

function NotificationBell() {
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const rootRef = useRef(null)
  const notificationIdsRef = useRef(new Set())
  const unreadIdsRef = useRef(new Set())

  useEffect(() => {
    let active = true

    notificationApi.getAll()
      .then(({ data }) => {
        if (!active) return
        notificationIdsRef.current = new Set(data.data.notifications.map((item) => item._id))
        unreadIdsRef.current = new Set(
          data.data.notifications.filter((item) => !item.isRead).map((item) => item._id),
        )
        setNotifications(data.data.notifications)
        setUnreadCount(data.data.unreadCount)
      })
      .catch((requestError) => {
        if (active) {
          setError(getApiErrorMessage(
            requestError,
            'నోటిఫికేషన్‌లు తాత్కాలికంగా అందుబాటులో లేవు.',
          ))
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!open) return undefined

    function closeOnOutsideClick(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }

    function closeOnEscape(event) {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  usePeerLendSocket({
    notificationCreated: (notification) => {
      if (!notification?._id) return
      if (notificationIdsRef.current.has(notification._id)) return
      notificationIdsRef.current.add(notification._id)
      if (!notification.isRead) {
        unreadIdsRef.current.add(notification._id)
        setUnreadCount((current) => current + 1)
      }
      setNotifications((current) => [notification, ...current].slice(0, 50))
    },
    notificationRead: ({ notificationId, isRead = true }) => {
      if (!notificationId) return
      const wasUnread = unreadIdsRef.current.has(notificationId)
      if (isRead) unreadIdsRef.current.delete(notificationId)
      else unreadIdsRef.current.add(notificationId)
      setNotifications((current) => current.map((item) => (
        item._id === notificationId ? { ...item, isRead } : item
      )))
      if (wasUnread !== !isRead) {
        setUnreadCount((current) => Math.max(0, current + (isRead ? -1 : 1)))
      }
    },
  })

  async function toggleRead(notification) {
    const nextIsRead = !notification.isRead
    setError('')
    try {
      const request = nextIsRead
        ? notificationApi.markRead(notification._id)
        : notificationApi.markUnread(notification._id)
      const { data } = await request
      const updated = data.data.notification
      const wasUnread = unreadIdsRef.current.has(updated._id)
      if (updated.isRead) unreadIdsRef.current.delete(updated._id)
      else unreadIdsRef.current.add(updated._id)
      setNotifications((current) => current.map((item) => (
        item._id === updated._id ? updated : item
      )))
      if (wasUnread !== !updated.isRead) {
        setUnreadCount((current) => Math.max(0, current + (updated.isRead ? -1 : 1)))
      }
    } catch (requestError) {
      setError(getApiErrorMessage(
        requestError,
        'ఈ నోటిఫికేషన్‌ను నవీకరించలేకపోయాం. దయచేసి మళ్లీ ప్రయత్నించండి.',
      ))
    }
  }

  return (
    <div className="notification-bell" ref={rootRef}>
      <button
        className="notification-bell-button"
        type="button"
        aria-label={unreadCount > 0 ? `నోటిఫికేషన్‌లు, చదవనివి ${unreadCount}` : 'నోటిఫికేషన్‌లు'}
        aria-expanded={open}
        aria-controls="notification-panel"
        onClick={() => setOpen((current) => !current)}
      >
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {unreadCount > 0 && (
          <span className="notification-bell-count" aria-hidden="true">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <section className="notification-panel" id="notification-panel" aria-label="నోటిఫికేషన్‌లు">
          <header className="notification-panel-heading">
            <div>
              <h2>నోటిఫికేషన్‌లు</h2>
              <span>చదవనివి {unreadCount}</span>
            </div>
            <button
              className="notification-panel-close"
              type="button"
              aria-label="నోటిఫికేషన్‌లను మూసివేయండి"
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </header>
          {error && <p className="notification-panel-error" role="alert">{error}</p>}
          {loading ? (
            <div className="notification-panel-empty" role="status">నోటిఫికేషన్‌లు లోడ్ అవుతున్నాయి…</div>
          ) : notifications.length === 0 ? (
            <div className="notification-panel-empty">మీరు అన్ని నోటిఫికేషన్‌లను చూశారు. కొత్త కార్యకలాపాలు ఇక్కడ కనిపిస్తాయి.</div>
          ) : (
            <ul className="notification-list">
              {notifications.map((notification) => (
                <li key={notification._id}>
                  <>
                    <button
                      className={`notification-item${notification.isRead ? ' notification-item-read' : ''}`}
                      type="button"
                      onClick={() => toggleRead(notification)}
                      aria-label={`${notification.isRead ? 'చదివిన' : 'చదవని'} నోటిఫికేషన్: ${translateApiMessage(notification.title)}. ${notification.isRead ? 'చదవనిదిగా' : 'చదివినదిగా'} గుర్తించండి`}
                    >
                      <span className="notification-item-indicator" aria-hidden="true" />
                      <span className="notification-item-content">
                        <strong>{translateApiMessage(notification.title)}</strong>
                        <span>{translateApiMessage(notification.message)}</span>
                        <time dateTime={notification.createdAt}>{formatTimestamp(notification.createdAt)}</time>
                      </span>
                      <span className="notification-item-status">
                        {notification.isRead ? 'చదివినది · చదవనిదిగా గుర్తించండి' : 'చదవనిది · చదివినదిగా గుర్తించండి'}
                      </span>
                    </button>
                    {notification.type === 'LOAN_SUBMITTED' && (notification.loanId || notification.loan) && (
                      <Link
                        className="notification-review-link"
                        to={`/lender/requests/${notification.loanId || notification.loan}`}
                        onClick={() => {
                          if (!notification.isRead) toggleRead(notification)
                          setOpen(false)
                        }}
                      >
                        రుణగ్రహీత అభ్యర్థనను సమీక్షించండి →
                      </Link>
                    )}
                  </>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

export default NotificationBell
