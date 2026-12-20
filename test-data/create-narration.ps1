$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$directory = Join-Path $PSScriptRoot 'demo-assets'
New-Item -ItemType Directory -Force -Path $directory | Out-Null
$lines = @(
 'Today we are planning the Smart Campus website launch. We agreed to use React for the dashboard and FastAPI for the backend.',
 'Sara will complete the student dashboard design by December twenty third, twenty twenty six.',
 'Ali will implement and test the login page by December twenty fourth, twenty twenty six.',
 'Hira will prepare the testing report by December twenty sixth, twenty twenty six.',
 'The launch is scheduled for December twenty eighth, twenty twenty six. Our main risk is protecting student data. We will review progress before launch.'
)
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
 $voice.SelectVoice('Microsoft David Desktop')
 $voice.Rate = 0
 for ($i=0; $i -lt $lines.Count; $i++) {
  $voice.SetOutputToWaveFile((Join-Path $directory ("clip-$i.wav")))
  $voice.Speak($lines[$i])
  $voice.SetOutputToNull()
 }
} finally { $voice.Dispose() }
