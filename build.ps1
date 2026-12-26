# ダウンローダーを作る（Windows に入っている .NET Framework 4 の csc.exe を使う） → CursorMascotSetup.exe
$fw = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$out = if ($args.Count) { $args[0] } else { "$PSScriptRoot\CursorMascotSetup.exe" }
& "$fw\csc.exe" /nologo /target:winexe /optimize+ /codepage:65001 "/out:$out" /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Core.dll /r:Microsoft.CSharp.dll /r:System.Web.Extensions.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "$PSScriptRoot\src\Setup.cs"
exit $LASTEXITCODE
