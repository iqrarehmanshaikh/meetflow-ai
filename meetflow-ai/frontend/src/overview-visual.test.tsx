import {render,screen,fireEvent} from '@testing-library/react'
import {it,expect} from 'vitest'
import {ActivityChart,WorkflowIllustration} from './overview-visual'

it('switches the activity period using actual supplied counts',()=>{
 const today=new Date(),earlier=new Date();earlier.setDate(today.getDate()-12)
 const key=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
 render(<ActivityChart activity={{[key(today)]:2,[key(earlier)]:3}}/>)
 expect(screen.getByText('2',{selector:'strong'})).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'30 days'}))
 expect(screen.getByText('5',{selector:'strong'})).toBeInTheDocument()
 expect(screen.getByRole('button',{name:'30 days'})).toHaveAttribute('aria-pressed','true')
})
it('shows a clear empty state and hides decorative illustration from assistive technology',()=>{
 const {container}=render(<><ActivityChart activity={{}}/><WorkflowIllustration/></>)
 expect(screen.getByText('No meetings in this period.')).toBeInTheDocument()
 expect(container.querySelector('.workflow-art')).toHaveAttribute('aria-hidden','true')
})
