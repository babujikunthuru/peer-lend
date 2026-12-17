import { useEffect } from 'react'

const cardSelector = '.ui-card, .card'
const reducedMotionQuery = '(prefers-reduced-motion: reduce)'

function useDashboardPointerEffects() {
  useEffect(() => {
    const motionPreference = window.matchMedia(reducedMotionQuery)

    function handlePointerMove(event) {
      if (event.pointerType === 'touch' || motionPreference.matches) return

      const target = event.target instanceof Element ? event.target : null
      const card = target?.closest(cardSelector)
      if (card) {
        const bounds = card.getBoundingClientRect()
        if (bounds.width && bounds.height) {
          const x = (event.clientX - bounds.left) / bounds.width - 0.5
          const y = (event.clientY - bounds.top) / bounds.height - 0.5
          card.style.setProperty('--ry', `${x * 12}deg`)
          card.style.setProperty('--rx', `${-y * 12}deg`)
        }
      }

      const hero = target?.closest('.lender-dashboard-hero')
      if (hero) {
        const bounds = hero.getBoundingClientRect()
        if (bounds.width && bounds.height) {
          const x = (event.clientX - bounds.left) / bounds.width - 0.5
          const y = (event.clientY - bounds.top) / bounds.height - 0.5
          hero.style.setProperty('--sy', `${-20 + x * 34}deg`)
          hero.style.setProperty('--sx', `${10 - y * 28}deg`)
        }
      }
    }

    function handlePointerOut(event) {
      if (event.pointerType === 'touch') return

      const target = event.target instanceof Element ? event.target : null
      const relatedTarget = event.relatedTarget instanceof Element ? event.relatedTarget : null
      const card = target?.closest(cardSelector)
      if (card && !card.contains(relatedTarget)) {
        card.style.setProperty('--rx', '0deg')
        card.style.setProperty('--ry', '0deg')
      }

      const hero = target?.closest('.lender-dashboard-hero')
      if (hero && !hero.contains(relatedTarget)) {
        hero.style.setProperty('--sy', '-20deg')
        hero.style.setProperty('--sx', '10deg')
      }
    }

    document.addEventListener('pointermove', handlePointerMove, { passive: true })
    document.addEventListener('pointerout', handlePointerOut)
    return () => {
      document.removeEventListener('pointermove', handlePointerMove)
      document.removeEventListener('pointerout', handlePointerOut)
    }
  }, [])
}

export default useDashboardPointerEffects
