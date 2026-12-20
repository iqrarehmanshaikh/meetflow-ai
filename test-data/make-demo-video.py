from pathlib import Path
import subprocess
import textwrap
from PIL import Image, ImageDraw, ImageFont
import imageio_ffmpeg

root = Path(__file__).resolve().parent
assets = root / 'demo-assets'
ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
slides = [
    ('PROJECT BRIEF', 'Smart Campus launch', 'React dashboard and FastAPI backend', 'Decision'),
    ('ACTION ITEM 01', 'Student dashboard design', 'Owner  Sara  |  Due  23 Dec 2026', 'Design'),
    ('ACTION ITEM 02', 'Implement and test login', 'Owner  Ali  |  Due  24 Dec 2026', 'Engineering'),
    ('ACTION ITEM 03', 'Prepare testing report', 'Owner  Hira  |  Due  26 Dec 2026', 'Quality assurance'),
    ('LAUNCH REVIEW', 'Launch on 28 December', 'Risk  Student data protection', 'Release'),
]
fonts = Path('C:/Windows/Fonts')
def font(name, size): return ImageFont.truetype(str(fonts / name), size)
for i, (label, title, detail, tag) in enumerate(slides):
    image = Image.new('RGB', (1280, 720), '#14392e')
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((58, 52, 1222, 668), radius=35, fill='#20513f', outline='#477660', width=2)
    draw.text((100, 91), 'MEETFLOW AI  /  DEMO MEETING', font=font('segoeuib.ttf', 22), fill='#b9d8c6')
    draw.line((100, 146, 1180, 146), fill='#54816a', width=2)
    draw.text((100, 203), label, font=font('segoeuib.ttf', 23), fill='#b7e3c7')
    draw.text((96, 262), title, font=font('segoeuib.ttf', 55), fill='#f4f7ef')
    draw.text((100, 358), detail, font=font('segoeui.ttf', 32), fill='#d5e8d9')
    draw.text((100, 476), tag, font=font('segoeui.ttf', 25), fill='#b9d8c6')
    for j in range(5):
        x = 100 + j * 218
        draw.rounded_rectangle((x, 604, x+195, 613), radius=5, fill='#b7e3c7' if j <= i else '#477660')
    png = assets / f'slide-{i}.png'
    image.save(png)
    subprocess.run([ffmpeg, '-loglevel', 'error', '-y', '-loop', '1', '-i', str(png),
        '-i', str(assets / f'clip-{i}.wav'), '-c:v', 'libx264', '-preset', 'veryfast',
        '-tune', 'stillimage', '-pix_fmt', 'yuv420p', '-r', '24', '-c:a', 'aac', '-b:a', '128k',
        '-shortest', str(assets / f'part-{i}.mp4')], check=True)
listing = assets / 'parts.txt'
listing.write_text(''.join(f"file 'part-{i}.mp4'\n" for i in range(len(slides))), encoding='utf-8')
subprocess.run([ffmpeg, '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(listing),
    '-c', 'copy', '-movflags', '+faststart', str(root / 'smart-campus-meeting.mp4')], check=True)
