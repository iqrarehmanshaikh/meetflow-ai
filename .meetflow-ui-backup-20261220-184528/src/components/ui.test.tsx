import {render,screen,fireEvent} from '@testing-library/react'
import {describe,it,expect,vi} from 'vitest'
import {Button,Badge,Empty,Field} from './ui'
describe('accessible components',()=>{
 it('provides an accessible button and feedback label',()=>{
  const click=vi.fn();render(<><Button onClick={click}>Save</Button><Badge>Completed</Badge></>)
  fireEvent.click(screen.getByRole('button',{name:'Save'}));expect(click).toHaveBeenCalledOnce()
  expect(screen.getByText('Completed')).toBeInTheDocument()
 })
 it('associates form fields and explains empty states',()=>{
  render(<><Field label="Meeting title"><input/></Field><Empty title="No meetings">Add a meeting to begin.</Empty></>)
  expect(screen.getByLabelText('Meeting title')).toBeInTheDocument()
  expect(screen.getByText('Add a meeting to begin.')).toBeInTheDocument()
 })
})
