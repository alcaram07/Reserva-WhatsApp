import { BrowserRouter, Link, Route, Routes, useParams } from 'react-router-dom'
import { AuthProvider } from './AuthProvider'
import { ToastProvider } from './ToastProvider'
import AdminPanel from './pages/AdminPanel'
import Landing from './pages/Landing'
import Reservar from './pages/Reservar'
import SuperPanel from './pages/SuperPanel'
import './App.css'

// `key={slug}` reinicia el estado de la página si se pasa de una barbería a otra sin recargar.
function ReservarRoute() {
  const { slug = '' } = useParams()
  return <Reservar key={slug} slug={slug.toLowerCase()} />
}

function AdminRoute() {
  const { slug = '' } = useParams()
  return <AdminPanel key={slug} slug={slug.toLowerCase()} />
}

function NoEncontrada() {
  return (
    <div className="app-container">
      <main className="main-content estado-pagina">
        <h2>Página no encontrada</h2>
        <Link to="/">Volver al inicio</Link>
      </main>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/b/:slug" element={<ReservarRoute />} />
            <Route path="/b/:slug/admin" element={<AdminRoute />} />
            <Route path="/super" element={<SuperPanel />} />
            <Route path="*" element={<NoEncontrada />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
