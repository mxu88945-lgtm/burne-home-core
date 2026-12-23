import { createHashRouter } from 'react-router-dom'
import AppLayout from '@/components/layout/AppLayout'
import Home from '@/pages/Home'
import MemoryLibrary from '@/pages/MemoryLibrary'
import MemoryDiagnostics from '@/pages/MemoryDiagnostics'
import MemoryArchive from '@/pages/MemoryArchive'
import Chat from '@/pages/Chat'
import PhonePage from '@/pages/PhonePage'
import ReadingRoom from '@/pages/ReadingRoom'
import CalendarPage from '@/pages/CalendarPage'
import DoudizhuPage from '@/pages/DoudizhuPage'
import ReadingPage from '@/pages/settings/ReadingPage'
import Persona from '@/pages/Persona'
import ThemePage from '@/pages/ThemePage'
import Search from '@/pages/Search'
import Settings from '@/pages/Settings'
import SyncPage from '@/pages/settings/SyncPage'
import ApiPage from '@/pages/settings/ApiPage'
import UsagePage from '@/pages/settings/UsagePage'
import DataPage from '@/pages/settings/DataPage'
import PrivacyPage from '@/pages/settings/PrivacyPage'
import TtsPage from '@/pages/settings/TtsPage'
import AppearancePage from '@/pages/settings/AppearancePage'
import ImageGenPage from '@/pages/settings/ImageGenPage'
import VisionPage from '@/pages/settings/VisionPage'
import MemoryModelPage from '@/pages/settings/MemoryModelPage'
import PeoplePage from '@/pages/settings/PeoplePage'
import AlbumPage from '@/pages/settings/AlbumPage'
import DiaryPage from '@/pages/settings/DiaryPage'
import SelfCardPage from '@/pages/settings/SelfCardPage'
import SensePage from '@/pages/settings/SensePage'
import BodyStatePage from '@/pages/settings/BodyStatePage'
import PausePage from '@/pages/settings/PausePage'
import PrivacyRoomPage from '@/pages/settings/PrivacyRoomPage'
import PushPage from '@/pages/settings/PushPage'
import RoleWakePage from '@/pages/settings/RoleWakePage'
import RelayPage from '@/pages/settings/RelayPage'
import GuardPage from '@/pages/settings/GuardPage'
import SemanticPage from '@/pages/settings/SemanticPage'
import SttPage from '@/pages/settings/SttPage'
import { LettersList, LetterRead, LetterCompose, LetterSettingsPage } from '@/pages/LettersPage'
import { WishesList, WishDetail, WishSettingsPage } from '@/pages/WishesPage'
import { YearCardPage, YearCardPreview, YearCardSettingsPage } from '@/pages/YearCardPage'
import { CodeDeskList, CodeDeskEditor, CodeDeskSnapshots, CodeDeskSettingsPage } from '@/pages/CodeDeskPage'
import NotFound from '@/pages/NotFound'

export const router = createHashRouter([
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: <Home /> },
      { path: 'memories', element: <MemoryLibrary /> },
      { path: 'memory-diagnostics', element: <MemoryDiagnostics /> },
      { path: 'memory-archive', element: <MemoryArchive /> },
      { path: 'chat', element: <Chat /> },
      { path: 'phone', element: <PhonePage /> },
      { path: 'letters', element: <LettersList /> },
      { path: 'letters/new', element: <LetterCompose /> },
      { path: 'letters/settings', element: <LetterSettingsPage /> },
      { path: 'letters/:id', element: <LetterRead /> },
      { path: 'wishes', element: <WishesList /> },
      { path: 'wishes/settings', element: <WishSettingsPage /> },
      { path: 'wishes/:id', element: <WishDetail /> },
      { path: 'yearcard', element: <YearCardPage /> },
      { path: 'yearcard/settings', element: <YearCardSettingsPage /> },
      { path: 'yearcard/:year', element: <YearCardPage /> },
      { path: 'yearcard/:year/card', element: <YearCardPreview /> },
      { path: 'codedesk', element: <CodeDeskList /> },
      { path: 'codedesk/settings', element: <CodeDeskSettingsPage /> },
      { path: 'codedesk/:id', element: <CodeDeskEditor /> },
      { path: 'codedesk/:id/snapshots', element: <CodeDeskSnapshots /> },
      { path: 'reading', element: <ReadingRoom /> },
      { path: 'calendar', element: <CalendarPage /> },
      { path: 'doudizhu', element: <DoudizhuPage /> },
      { path: 'settings/reading', element: <ReadingPage /> },
      { path: 'persona', element: <Persona /> },
      { path: 'theme', element: <ThemePage /> },
      { path: 'search', element: <Search /> },
      { path: 'settings', element: <Settings /> },
      { path: 'settings/sync', element: <SyncPage /> },
      { path: 'settings/api', element: <ApiPage /> },
      { path: 'settings/tts', element: <TtsPage /> },
      { path: 'settings/imagegen', element: <ImageGenPage /> },
      { path: 'settings/vision', element: <VisionPage /> },
      { path: 'settings/memory-model', element: <MemoryModelPage /> },
      { path: 'settings/people', element: <PeoplePage /> },
      { path: 'settings/album', element: <AlbumPage /> },
      { path: 'settings/diary', element: <DiaryPage /> },
      { path: 'settings/self-card', element: <SelfCardPage /> },
      { path: 'settings/sense', element: <SensePage /> },
      { path: 'settings/body-state', element: <BodyStatePage /> },
      { path: 'settings/pause', element: <PausePage /> },
      { path: 'settings/privacy-room', element: <PrivacyRoomPage /> },
      { path: 'settings/push', element: <PushPage /> },
      { path: 'settings/role-wake', element: <RoleWakePage /> },
      { path: 'settings/relay', element: <RelayPage /> },
      { path: 'settings/guard', element: <GuardPage /> },
      { path: 'settings/semantic', element: <SemanticPage /> },
      { path: 'settings/stt', element: <SttPage /> },
      { path: 'settings/appearance', element: <AppearancePage /> },
      { path: 'settings/usage', element: <UsagePage /> },
      { path: 'settings/data', element: <DataPage /> },
      { path: 'settings/privacy', element: <PrivacyPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
])
