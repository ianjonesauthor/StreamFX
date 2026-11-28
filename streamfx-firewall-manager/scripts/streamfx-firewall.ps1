[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('Status', 'Install', 'Remove')]
    [string]$Action,
    [switch]$Elevated
)

$ErrorActionPreference = 'Stop'
$RuleName = 'StreamFX Local Network TCP 3000'
$RuleDescription = 'Allows StreamFX Live on TCP port 3000 from the local subnet on Private networks only.'

function Test-Administrator {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

if ($Action -eq 'Status') {
    try {
        $rules = @(Get-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue)
        $enabledRules = @($rules | Where-Object { $_.Enabled -eq 'True' -and $_.Direction -eq 'Inbound' -and $_.Action -eq 'Allow' })
        $valid = $false
        foreach ($rule in $enabledRules) {
            $port = $rule | Get-NetFirewallPortFilter
            $address = $rule | Get-NetFirewallAddressFilter
            if (($rule.Profile -match 'Private') -and $port.Protocol -eq 'TCP' -and (@($port.LocalPort) -contains '3000') -and (@($address.RemoteAddress) -contains 'LocalSubnet')) {
                $valid = $true
                break
            }
        }
        [pscustomobject]@{ success = $true; installed = ($rules.Count -gt 0); enabled = $valid; ruleName = $RuleName; port = 3000; profile = 'Private'; remoteAddress = 'LocalSubnet' } | ConvertTo-Json -Compress
        exit 0
    } catch {
        [pscustomobject]@{ success = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress
        exit 1
    }
}

if (-not (Test-Administrator)) {
    try {
        $quotedScript = '"' + $PSCommandPath + '"'
        $arguments = "-NoProfile -ExecutionPolicy Bypass -File $quotedScript -Action $Action -Elevated"
        $process = Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $arguments -Wait -PassThru
        if ($process.ExitCode -ne 0) { exit $process.ExitCode }
        exit 0
    } catch {
        # UAC cancellation or elevation failure
        [Console]::Error.WriteLine($_.Exception.Message)
        exit 1223
    }
}

try {
    if ($Action -eq 'Install') {
        Get-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
        New-NetFirewallRule -DisplayName $RuleName -Description $RuleDescription -Direction Inbound -Action Allow -Enabled True -Protocol TCP -LocalPort 3000 -Profile Private -RemoteAddress LocalSubnet | Out-Null
    } elseif ($Action -eq 'Remove') {
        Get-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
    }
    exit 0
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
