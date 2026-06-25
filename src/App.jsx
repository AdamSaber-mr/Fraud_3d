import { useCallback, useState } from 'react'
import StadVanTransacties from './story/StadVanTransacties.jsx'
import Dashboard from './dashboard/Dashboard.jsx'

export default function App() {
  // 'story' → the scroll-driven 3D narrative; 'dashboard' → the data view it opens into.
  const [view, setView] = useState('story')
  // Remount the story fresh each time we return, so it replays from scroll 0.
  const [storyKey, setStoryKey] = useState(0)

  const enterDashboard = useCallback(() => setView('dashboard'), [])

  const backToStory = useCallback(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
    setStoryKey((k) => k + 1)
    setView('story')
  }, [])

  if (view === 'dashboard') {
    return <Dashboard onBack={backToStory} />
  }
  return <StadVanTransacties key={storyKey} onEnter={enterDashboard} />
}
