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


function Home() {
  const logos = ["Acme", "Globex", "Umbrella", "Soylent", "Initech", "Hooli"];

  const features = [
    { title: "Lightning-fast setup", desc: "Go from signup to results in minutes." },
    { title: "Smart matching", desc: "AI matches your CV to the best courses for you." },
    { title: "Enterprise-grade security", desc: "Best-practice auth and data protection." },
    { title: "Actionable insights", desc: "See why a course is recommended—transparent logic." },
    { title: "Scales with you", desc: "From first CV to thousands of profiles." },
    { title: "Human support", desc: "Real help when you need it, not bots." },
  ];

  const testimonials = [
    {
      quote:
        "We improved placement outcomes in the first month. The recommendations feel tailored, not generic.",
      name: "Alex Johnson",
      role: "Program Lead, Globex Academy",
    },
    {
      quote:
        "Uploading my CV and getting curated courses saved me days of searching. Super easy.",
      name: "Priya Patel",
      role: "Data Analyst (Career Switcher)",
    },
    {
      quote:
        "Clear, credible suggestions with reasons I can trust. It’s become part of our student onboarding.",
      name: "Daniel Cho",
      role: "CTO, Initech Learning",
    },
  ];

  const faqs = [
    {
      q: "How does the recommendation engine work?",
      a: "We analyze your CV for skills, experience, and goals, then match to course metadata and outcomes. You’ll also see ‘why’ a course fits.",
    },
    {
      q: "Is my data secure?",
      a: "Yes. We follow best practices for auth, encryption at rest/in transit, and never sell your data.",
    },
    {
      q: "Do I need to pay to try it?",
      a: "No. Create a free account, upload your CV, and preview recommendations before upgrading.",
    },
    {
      q: "Which file types do you support?",
      a: "PDF and DOCX work best. You can also paste plain text.",
    },
  ];

  function StarRow() {
    return (
      <div className="flex items-center gap-1 text-yellow-500">
        {Array.from({ length: 5 }).map((_, i) => (
          <svg
            key={i}
            className="h-4 w-4"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.967 0 1.371 1.24.588 1.81l-2.802 2.036a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.802-2.036a1 1 0 00-1.176 0l-2.802 2.036c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.88 8.719c-.783-.57-.379-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
          </svg>
        ))}
      </div>
    );
  }

  function FAQItem({ q, a }) {
    const [open, setOpen] = React.useState(false);
    return (
      <div className="rounded-xl border bg-white">
        <button
          className="flex w-full items-center justify-between p-4 text-left"
          onClick={() => setOpen(!open)}
        >
          <span className="text-base font-semibold text-slate-900">{q}</span>
          <svg
            className={`h-5 w-5 transition-transform ${open ? "rotate-180" : ""
              }`}
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path d="M5.23 7.21a.75.75 0 011.06.02L10 10.17l3.71-2.94a.75.75 0 111.06 1.06l-4.24 3.36a.75.75 0 01-.94 0L5.21 8.29a.75.75 0 01.02-1.08z" />
          </svg>
        </button>
        {open && <div className="px-4 pb-4 text-slate-600">{a}</div>}
      </div>
    );
  }

  return (
    <main>
      {/* Hero */}
      <header className="bg-gradient-to-b from-white to-slate-50">
        <div className="mx-auto max-w-7xl px-6 pt-16 pb-14 text-center">
          <h1 className="mt-6 text-4xl font-bold text-slate-900 sm:text-6xl">
            Upload your CV. Get tailored course recommendations.
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-slate-600 sm:text-xl">
            Let our AI analyze your experience and goals to surface the most relevant learning paths.
          </p>
          <div className="mt-8 flex items-center justify-center gap-3">
            <Link
              to="/register"
              className="rounded-2xl bg-slate-900 px-6 py-3 text-white shadow hover:bg-slate-800"
            >
              Get started free
            </Link>
            <Link
              to="/login"
              className="rounded-2xl border border-slate-300 px-6 py-3 text-slate-900 hover:bg-white"
            >
              I already have an account
            </Link>
          </div>
          <p className="mt-3 text-xs text-slate-500">No credit card required</p>
        </div>
      </header>

      {/* Logo wall */}
      <section className="border-y bg-white/70">
        <div className="mx-auto max-w-7xl px-6 py-10">
          <p className="text-center text-sm font-semibold text-slate-600">
            Trusted by learners and teams at
          </p>
          <div className="mt-6 grid grid-cols-2 gap-8 sm:grid-cols-3 lg:grid-cols-6 opacity-70">
            {logos.map((name) => (
              <div key={name} className="flex items-center justify-center text-slate-400">
                <svg viewBox="0 0 100 24" className="h-6 w-auto fill-current">
                  <rect width="100" height="24" rx="4" />
                </svg>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-7xl px-6 py-16">
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="text-3xl font-bold text-slate-900">Clear, credible recommendations — fast</h2>
          <p className="mt-3 text-slate-600">
            Opinionated defaults, powerful matching, and full transparency into why a course fits.
          </p>
        </div>
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.title} className="rounded-2xl border bg-white p-6 shadow-sm">
              <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100">
                <svg className="h-6 w-6 text-slate-900" viewBox="0 0 20 20" fill="currentColor">
                  <path d="M16.707 5.293a1 1 0 00-1.414-1.414L8 11.172 4.707 7.879A1 1 0 003.293 9.293l4 4a1 1 0 001.414 0l8-8z" />
                </svg>
              </div>
              <h3 className="text-lg font-semibold text-slate-900">{f.title}</h3>
              <p className="mt-1 text-slate-600">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Testimonials */}
      <section className="bg-white">
        <div className="mx-auto max-w-7xl px-6 py-16">
          <h2 className="text-3xl font-bold text-slate-900 text-center">Trusted by modern learners</h2>
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {testimonials.map((t, i) => (
              <div key={i} className="rounded-2xl border bg-white p-6 shadow-sm">
                <StarRow />
                <blockquote className="mt-4 text-slate-700">“{t.quote}”</blockquote>
                <div className="mt-6 text-sm font-semibold text-slate-900">{t.name}</div>
                <div className="text-sm text-slate-600">{t.role}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-6 py-16">
        <h2 className="text-center text-3xl font-bold text-slate-900">Frequently asked questions</h2>
        <div className="mt-8 space-y-3">
          {faqs.map((item, idx) => (
            <FAQItem key={idx} q={item.q} a={item.a} />
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="px-6">
        <div className="mx-auto max-w-7xl rounded-3xl bg-slate-900 px-8 py-12 text-center text-white">
          <h3 className="text-2xl font-semibold">Ready to get personalized course picks?</h3>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              to="/register"
              className="rounded-2xl bg-white px-6 py-3 text-slate-900 shadow hover:bg-slate-200"
            >
              Create your free account
            </Link>
            <Link
              to="/upload"
              className="rounded-2xl border border-slate-600 px-6 py-3 text-white hover:bg-slate-800"
            >
              Upload my CV
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-16 border-t bg-white">
        <div className="mx-auto max-w-7xl px-6 py-12 text-center text-slate-500 text-sm">
          © {new Date().getFullYear()} <strong>SkillTrackr</strong>. All rights reserved.
        </div>
      </footer>
    </main>
  );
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
        <Route path="/" element={<Home />} />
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
