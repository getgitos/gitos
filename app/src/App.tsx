import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { DeepLinks } from './DeepLinks'
import { UpdateNotice } from './UpdateNotice'
import { StoreProvider } from './lib/store'
import { MenuProvider } from './ui/Menu'
import { NeedRepo, Shell } from './Shell'
import { Home, Onboarding } from './screens/Home'
import { Repos } from './screens/Repos'
import { History } from './screens/History'
import { Changes } from './screens/Changes'
import { Branches } from './screens/Branches'
import { CreatePR, NeedHosting, PRDetail, PRList } from './screens/PRs'
import { IssueDetail, IssueList } from './screens/Issues'
import { Board, NeedSession } from './screens/Board'
import { CardDetail } from './screens/CardDetail'
import { Calendar, ListView, Timeline } from './screens/Planning'
import { Settings } from './screens/Settings'
import { Compare, Conflicts, Files, More, Notifications, RebaseInteractive, Recover, Tags, Terminal, Workspace } from './screens/Tools'

const repo = (el: React.ReactNode) => <NeedRepo>{el}</NeedRepo>
const hosted = (el: React.ReactNode) => (
  <NeedRepo>
    <NeedHosting>{el}</NeedHosting>
  </NeedRepo>
)
const session = (el: React.ReactNode) => <NeedSession>{el}</NeedSession>

export default function App() {
  return (
    <HashRouter>
      <DeepLinks />
      <UpdateNotice />
      <StoreProvider>
        <MenuProvider>
          <Shell>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/onboarding" element={<Onboarding />} />
              <Route path="/repos" element={<Repos />} />
              <Route path="/workspace" element={<Workspace />} />
              <Route path="/history" element={repo(<History />)} />
              <Route path="/changes" element={repo(<Changes />)} />
              <Route path="/branches" element={repo(<Branches />)} />
              <Route path="/recover" element={repo(<Recover />)} />
              <Route path="/tags" element={repo(<Tags />)} />
              <Route path="/files" element={repo(<Files />)} />
              <Route path="/compare" element={repo(<Compare />)} />
              <Route path="/terminal" element={repo(<Terminal />)} />
              <Route path="/rebase" element={repo(<RebaseInteractive />)} />
              <Route path="/conflicts" element={repo(<Conflicts />)} />
              <Route path="/prs" element={hosted(<PRList />)} />
              <Route path="/prs/new" element={hosted(<CreatePR />)} />
              <Route path="/prs/:number" element={hosted(<PRDetail />)} />
              <Route path="/issues" element={hosted(<IssueList />)} />
              <Route path="/issues/:number" element={hosted(<IssueDetail />)} />
              <Route path="/board" element={session(<Board />)} />
              <Route path="/list" element={session(<ListView />)} />
              <Route path="/timeline" element={session(<Timeline />)} />
              <Route path="/calendar" element={session(<Calendar />)} />
              <Route path="/card/:key" element={<CardDetail />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/settings" element={<Navigate to="/settings/accounts" replace />} />
              <Route path="/settings/:section" element={<Settings />} />
              <Route path="/more" element={<More />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Shell>
        </MenuProvider>
      </StoreProvider>
    </HashRouter>
  )
}
