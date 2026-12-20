import React,{lazy,Suspense} from 'react'
import ReactDOM from 'react-dom/client'
import {createBrowserRouter,RouterProvider,Navigate} from 'react-router-dom'
import {QueryClient,QueryClientProvider} from '@tanstack/react-query'
import {AppProvider,useApp} from './context'
import {Layout} from './layout'
import {Landing,Auth} from './public'
import {Overview,Meetings} from './dashboard'
import {NewMeeting} from './new-meeting'
import {Processing,ReportPage} from './report'
import {Tasks} from './tasks'
const Calendar=lazy(()=>import('./insights').then(m=>({default:m.Calendar})))
const AnalyticsPage=lazy(()=>import('./insights').then(m=>({default:m.AnalyticsPage})))
const SettingsPage=lazy(()=>import('./insights').then(m=>({default:m.SettingsPage})))
const loadPage=(page:React.ReactNode)=><Suspense fallback={<p role="status">Loading page…</p>}>{page}</Suspense>
import './styles.css'
import './public.css'
import './theme.css'
import './porcelain.css'
function Protected(){const {user,loading}=useApp();if(loading)return <div className="loading">Loading workspace…</div>;return user?<Layout/>:<Navigate to="/login" replace/>}
const router=createBrowserRouter([
 {path:'/',element:<Landing/>},
 {path:'/login',element:<Auth key="login" mode="login"/>},
 {path:'/signup',element:<Auth key="signup" mode="signup"/>},
 {path:'/forgot-password',element:<Auth key="forgot" mode="forgot"/>},
 {path:'/reset-password',element:<Auth key="reset" mode="reset"/>},
 {path:'/app',element:<Protected/>,children:[
  {index:true,element:<Overview/>},{path:'new',element:<NewMeeting/>},{path:'meetings',element:<Meetings/>},
  {path:'meetings/:id',element:<ReportPage/>},{path:'processing/:id',element:<Processing/>},
  {path:'tasks',element:<Tasks/>},{path:'calendar',element:loadPage(<Calendar/>)},{path:'analytics',element:loadPage(<AnalyticsPage/>)},{path:'settings',element:loadPage(<SettingsPage/>)}
 ]},{path:'*',element:<Navigate to="/" replace/>}
])
const client=new QueryClient({defaultOptions:{queries:{retry:1,staleTime:10000,refetchOnWindowFocus:false}}})
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><QueryClientProvider client={client}><AppProvider><RouterProvider router={router}/></AppProvider></QueryClientProvider></React.StrictMode>)
