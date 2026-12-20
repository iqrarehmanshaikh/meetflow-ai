"""Isolated UI review server. Synthetic fixtures never touch the application database."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit
import json
import sys

root = Path(sys.argv[1]).resolve()
now = datetime.now(timezone.utc)
user = {'id':1,'name':'Alex Morgan','email':'review@example.com'}
prefs = {'default_language':'auto','summary_style':'standard','keep_audio':True,'notifications':True}
report = {'executive':'The team agreed on the launch plan.','detailed':'Design and engineering will prepare the first release.',
          'topics':['Dashboard design'],'points':['Launch review'],'risks':['Student data security'],'followups':['Review authentication']}
meetings = [{'id':1,'title':'Smart Campus planning','description':'Launch planning','kind':'Project Discussion','language':'en',
             'notes':'','consent':True,'created_at':now.isoformat(),'participants':['Sara','Ali'],'duration':180,
             'has_audio':True,'status':'complete','job_id':1,'summary':report['executive'],'task_count':2,'report':report,
             'decisions':[{'text':'Use React for the dashboard.','evidence':'We agreed to use React.'}]}]
tasks = [{'id':1,'meeting_id':1,'title':'Design dashboard','description':'Prepare the dashboard design','assignee':'Sara',
          'deadline':(now+timedelta(days=2)).date().isoformat(),'priority':'High','status':'To Do','needs_review':False,'created_at':now.isoformat()},
         {'id':2,'meeting_id':1,'title':'Test login','description':'Verify authentication','assignee':'Ali',
          'deadline':(now+timedelta(days=4)).date().isoformat(),'priority':'Medium','status':'Completed','needs_review':False,'created_at':now.isoformat()}]
stages = ['Audio processing','Transcription','Speaker identification','Meeting analysis','Summary generation',
          'Decision extraction','Action item extraction','Task creation','Report generation']

class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs): super().__init__(*args,directory=str(root),**kwargs)
    def reply(self,obj,status=200):
        data=json.dumps(obj).encode(); self.send_response(status); self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(data))); self.end_headers(); self.wfile.write(data)
    def do_GET(self):
        path=urlsplit(self.path).path
        if not path.startswith('/api/'):
            if not Path(self.translate_path(path)).is_file(): self.path='/index.html'
            return super().do_GET()
        p=path[4:]
        if p=='/auth/me': return self.reply(user)
        if p=='/meetings': return self.reply(meetings)
        if p=='/tasks': return self.reply(tasks)
        if p=='/settings': return self.reply({'preferences':prefs,'provider':'groq'})
        if p=='/notifications': return self.reply([])
        if p=='/analytics':
            activity={(now-timedelta(days=i)).date().isoformat():1+(i%3) for i in (0,1,3,4,7,10,14,20,25)}
            return self.reply({'meetings':sum(activity.values()),'duration':180,'tasks':len(tasks),
                'completed':sum(t['status']=='Completed' for t in tasks),'pending':sum(t['status']!='Completed' for t in tasks),
                'activity':activity,'workload':{'Sara':1}})
        if p=='/meetings/1': return self.reply(meetings[0])
        if p=='/meetings/1/transcript': return self.reply({'language':'en','speaker_mode':'unavailable','segments':[
            {'id':1,'start':0,'end':5,'text':'We agreed to use React.','speaker':None,'confirmed':False}]})
        if p=='/processing/1': return self.reply({'id':1,'meeting_id':1,'status':'complete','stages':dict.fromkeys(stages,'complete'),'error':None})
        return self.reply({'detail':'Not found in review fixture'},404)
    def mutate(self):
        p=urlsplit(self.path).path[4:]; size=int(self.headers.get('Content-Length',0)); raw=self.rfile.read(size)
        try: body=json.loads(raw or b'{}')
        except ValueError: body={}
        if p in ('/auth/login','/auth/register','/auth/change-password'): return self.reply({'token':'review-only','user':user})
        if p=='/auth/profile': user.update(body); return self.reply(user)
        if p=='/settings': prefs.update(body); return self.reply({'preferences':prefs})
        if p=='/tasks' and self.command=='POST':
            item={**body,'id':max(t['id'] for t in tasks)+1,'created_at':now.isoformat()}; tasks.append(item); return self.reply(item,201)
        if p.startswith('/tasks/'):
            item=next((t for t in tasks if str(t['id'])==p.split('/')[-1]),None)
            if not item: return self.reply({'detail':'Task not found'},404)
            if self.command=='DELETE': tasks.remove(item); return self.reply({'message':'Deleted'})
            item.update(body); return self.reply(item)
        if p=='/meetings' and self.command=='POST':
            item={**meetings[0],**body,'id':len(meetings)+1,'status':'draft','job_id':None}; meetings.append(item); return self.reply(item,201)
        if p=='/meetings/1/summary': report.update(body); return self.reply({'message':'Saved'})
        return self.reply({'message':'Review action completed'})
    do_POST=mutate
    do_PATCH=mutate
    do_DELETE=mutate

ThreadingHTTPServer(('127.0.0.1',58082),Handler).serve_forever()
