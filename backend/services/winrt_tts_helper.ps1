<#
.SYNOPSIS
Local zero-cost Windows WinRT SpeechSynthesizer helper for Toon Tamasha.
- `--list` outputs JSON of all installed WinRT OneCore voices (`DisplayName`, `Language`, `Gender`, `Id`).
- `--batch <config.json>` synthesizes a list of lyric line objects into separate WAV files in one process.
Requires Windows 10/11 Windows PowerShell 5.1+ with WinRT SpeechSynthesis runtime.
#>

param(
    [switch]$List,
    [string]$Batch = ""
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and
    $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await-WinRtOp($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    return $netTask.Result
}

[Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType=WindowsRuntime] | Out-Null

if ($List) {
    $voices = @()
    foreach ($v in [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices) {
        $voices += [PSCustomObject]@{
            id = $v.Id
            name = $v.DisplayName
            language = $v.Language
            gender = $v.Gender.ToString()
        }
    }
    if ($voices.Count -eq 1) {
        ConvertTo-Json -InputObject @($voices) -Depth 3 -Compress
    } else {
        $voices | ConvertTo-Json -Depth 3 -Compress
    }
    exit 0
}

if ($Batch) {
    $rawJson = [System.IO.File]::ReadAllText($Batch, [System.Text.Encoding]::UTF8)
    $cfg = $rawJson | ConvertFrom-Json
    $allVoices = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices

    $selectedVoice = $null
    if ($cfg.voiceName) {
        $selectedVoice = $allVoices | Where-Object { $_.DisplayName -eq $cfg.voiceName } | Select-Object -First 1
    }
    if (-not $selectedVoice -and $cfg.languagePrefix) {
        $selectedVoice = $allVoices | Where-Object { $_.Language.ToLower().StartsWith($cfg.languagePrefix.ToLower()) } | Select-Object -First 1
    }
    if (-not $selectedVoice) {
        throw "Requested WinRT voice '$($cfg.voiceName)' / language '$($cfg.languagePrefix)' is not installed."
    }

    $synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
    $synth.Voice = $selectedVoice

    try {
        $synth.Options.AppendedSilence = [Windows.Media.SpeechSynthesis.SpeechSilence]::Min
    } catch { }

    $results = @()
    foreach ($item in $cfg.segments) {
        try {
            if ($item.rate) { $synth.Options.SpeakingRate = [double]$item.rate } else { $synth.Options.SpeakingRate = 1.0 }
            if ($item.pitch) { $synth.Options.AudioPitch = [double]$item.pitch } else { $synth.Options.AudioPitch = 1.0 }
        } catch { }

        $stream = Await-WinRtOp ($synth.SynthesizeTextToStreamAsync([string]$item.speakText)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
        $netStream = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
        $ms = New-Object System.IO.MemoryStream
        $netStream.CopyTo($ms)
        [System.IO.File]::WriteAllBytes([string]$item.outPath, $ms.ToArray())
        $ms.Dispose()
        $netStream.Dispose()
        $stream.Dispose()

        $results += [PSCustomObject]@{
            id = $item.id
            outPath = $item.outPath
            bytes = (Get-Item $item.outPath).Length
        }
    }

    $synth.Dispose()
    [PSCustomObject]@{
        voice = $selectedVoice.DisplayName
        language = $selectedVoice.Language
        segments = $results
    } | ConvertTo-Json -Depth 4 -Compress
    exit 0
}

throw "Specify either -List or -Batch <jsonPath>."
