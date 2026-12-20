import {render,screen,fireEvent,waitFor} from '@testing-library/react'
import {it,expect,vi} from 'vitest'
import {createMemoryRouter,RouterProvider} from 'react-router-dom'
import {QueryClient,QueryClientProvider} from '@tanstack/react-query'
import {AppProvider} from './context'
import {NewMeeting} from './new-meeting'
it('requires consent before starting a recording',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({preferences:{default_language:'auto'}}),{status:200})))
 const router=createMemoryRouter([{path:'/new',element:<NewMeeting/>}],{initialEntries:['/new']})
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><AppProvider><RouterProvider router={router}/></AppProvider></QueryClientProvider>)
 fireEvent.change(screen.getByLabelText('Meeting title'),{target:{value:'Planning'}})
 fireEvent.click(screen.getByRole('button',{name:'Start recording'}))
 await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('Confirm participant consent'))
 expect(fetch).not.toHaveBeenCalledWith('/api/meetings',expect.anything())
 vi.unstubAllGlobals()
})
