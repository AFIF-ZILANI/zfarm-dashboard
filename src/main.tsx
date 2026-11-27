import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api'
import { ThemeProvider } from 'next-themes'
import './index.css'
import App from './App.tsx'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AuthProvider } from '@/components/auth/auth-provider'

// Any load that fails -- a dropdown's options, a chart, a KPI card, not just tables -- gets one shared,
// deduplicated toast with Try again, so nothing fails silently. Pages still show their own inline state.
const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      // A dead session is handled by AuthProvider (back to login); a 404 by the page that asked; the sign-in
      // check has its own full-screen message.
      if (error instanceof ApiError && (error.status === 401 || error.status === 404)) return
      if (query.queryKey[0] === 'auth') return
      toast.error("Some information couldn't load", {
        id: 'load-error',
        duration: 10_000,
        description: error.message,
        action: {
          label: 'Try again',
          onClick: () => void queryClient.refetchQueries({ predicate: (q) => q.state.status === 'error' }),
        },
      })
    },
  }),
  defaultOptions: {
    queries: {
      // One quick retry for a blip; a 4xx won't change on retry. The default (3 with backoff) kept
      // skeletons up for ~7s before saying anything.
      retry: (count, error) => count < 1 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
})

// A data router (one catch-all route around the existing <Routes>) only so forms can use useBlocker
// to warn before leaving with unsaved work; routing itself still lives in App.tsx.
const router = createBrowserRouter([
  {
    path: '*',
    element: (
      <AuthProvider>
        <App />
      </AuthProvider>
    ),
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delay={200}>
          <RouterProvider router={router} />
        </TooltipProvider>
        <Toaster />
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
)
