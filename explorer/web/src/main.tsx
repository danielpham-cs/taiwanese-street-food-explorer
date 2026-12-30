import '@fontsource-variable/inter'
import '@fontsource/noto-serif-tc/700.css'
import './styles.css'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { AppShell } from './components/AppShell'
import { ErrorPage } from './components/ErrorPage'
import { LangProvider } from './i18n'
import { DishPage } from './pages/Dish'
import { EvalPage } from './pages/Eval'
import { FridgePage } from './pages/Fridge'
import { HomePage } from './pages/Home'
import { MePage } from './pages/Me'
import { PassportPage } from './pages/Passport'
import { SearchPage } from './pages/Search'
import { SpacePage } from './pages/Space'
import { NotFoundPage } from './pages/NotFound'

if (new URLSearchParams(location.search).has('still')) document.documentElement.classList.add('still')

function Boom(): never {
  throw new Error('A test error from /__boom')
}

const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    errorElement: <ErrorPage />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'search', element: <SearchPage /> },
      { path: 'dish/:id', element: <DishPage /> },
      { path: 'fridge', element: <FridgePage /> },
      { path: 'me', element: <MePage /> },
      { path: 'passport', element: <PassportPage /> },
      { path: 'eval', element: <EvalPage /> },
      { path: 'space', element: <SpacePage /> },
      // dev only: a page that throws, to check the error page
      ...(import.meta.env.DEV ? [{ path: '__boom', element: <Boom /> }] : []),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
})

// Errors React catches still reach the console, with the component stack, so they can be traced.
const logError = (kind: string) => (error: unknown, info: { componentStack?: string }) =>
  console.error(`[${kind}]`, error, info.componentStack ?? '')

createRoot(document.getElementById('root')!, {
  onCaughtError: logError('caught'),
  onUncaughtError: logError('uncaught'),
}).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <LangProvider>
        <RouterProvider router={router} />
      </LangProvider>
    </QueryClientProvider>
  </StrictMode>,
)
