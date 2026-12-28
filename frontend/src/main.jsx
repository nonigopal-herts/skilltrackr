import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Link, Navigate } from 'react-router-dom'
import './index.css'
import Login from './pages/Login.jsx'
import Register from './pages/Register.jsx'
import Profile from './pages/Profile.jsx'
import UploadResume from './pages/UploadResume.jsx'
import Recommendations from './pages/Recommendations.jsx'
import Courses from './pages/Courses.jsx'
import PathPlanner from './pages/PathPlanner.jsx'
import ModuleExplorer from './pages/ModuleExplorer.jsx'
import RagAssistant from './pages/RagAssistant.jsx'
import EvaluationDashboard from './pages/EvaluationDashboard.jsx'
import ReviewDashboard from './pages/ReviewDashboard.jsx'
import CanvasDashboard from './pages/CanvasDashboard.jsx'
import PortfolioHome from './pages/PortfolioHome.jsx'


const api = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';
const moduleApi = import.meta.env.VITE_MODULE_API_URL || '/api';

function Nav() {
  const token = localStorage.getItem('token');
  return (
    <nav aria-label="Main navigation" className="bg-white shadow p-4 flex flex-wrap items-center gap-x-4 gap-y-2">
      <Link to="/" className="font-semibold">SkillTrackr</Link>
      {token && <Link to="/profile">Profile</Link>}
      {token && <Link to="/upload">Upload CV</Link>}
      {token && <Link to="/recommendations">Recommendations</Link>}
      <Link to="/courses">Courses</Link>
      <Link to="/modules" className="font-medium text-teal-800">Module Explorer</Link>
      <Link to="/assistant" className="font-medium text-teal-800">Learning Assistant</Link>
      <Link to="/evaluation" className="font-medium text-teal-800">AI Evaluation Lab</Link>
      <Link to="/review" className="font-medium text-teal-800">Human Review</Link>
      <Link to="/canvas" className="font-medium text-teal-800">Canvas Integration</Link>
      {token && <Link to="/path">Course Path</Link>}
      <div className="ml-auto">
        {token ? <button className="text-red-600" onClick={() => { localStorage.removeItem('token'); location.href = '/' }}>Logout</button> : <>
          <Link to="/login" className="mr-3">Login</Link>
          <Link to="/register">Register</Link>
        </>}
      </div>
    </nav>
  )
}


function RequireAuth({ children }) {
  const token = localStorage.getItem('token');
  return token ? children : <Navigate to="/login" replace />
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <Nav />
      <Routes>
        <Route path="/" element={<PortfolioHome />} />
        <Route path="/courses" element={<Courses api={api} />} />
        <Route path="/modules" element={<ModuleExplorer api={moduleApi} />} />
        <Route path="/assistant" element={<RagAssistant api={moduleApi} />} />
        <Route path="/evaluation" element={<EvaluationDashboard />} />
        <Route path="/review" element={<ReviewDashboard />} />
        <Route path="/canvas" element={<CanvasDashboard />} />
        <Route path="/login" element={<Login api={api} />} />
        <Route path="/register" element={<Register api={api} />} />
        <Route path="/profile" element={<RequireAuth><Profile api={api} /></RequireAuth>} />
        <Route path="/upload" element={<RequireAuth><UploadResume api={api} /></RequireAuth>} />
        <Route path="/recommendations" element={<RequireAuth><Recommendations api={api} /></RequireAuth>} />
        <Route path="/path" element={<RequireAuth><PathPlanner api={api} /></RequireAuth>} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
)
