# Reads and grants Windows account rights such as "Log on as a batch job" (SeBatchLogonRight)
# through Windows' own security-policy functions (advapi32 Lsa*), by account SID.
# Used by setup-site-user.ps1. Dot-source it:  . .\account-rights.ps1
#   [SurronkingLsa]::Rights('<SID>')            the rights given directly to that account
#   [SurronkingLsa]::Add('<SID>', 'SeBatchLogonRight')   needs an administrator window
# Reading works in a normal window; adding needs an administrator.
if (-not ('SurronkingLsa' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Security.Principal;

public static class SurronkingLsa {
    [StructLayout(LayoutKind.Sequential)]
    struct LSA_UNICODE_STRING { public ushort Length; public ushort MaximumLength; public IntPtr Buffer; }
    [StructLayout(LayoutKind.Sequential)]
    struct LSA_OBJECT_ATTRIBUTES { public int Length; public IntPtr RootDirectory; public IntPtr ObjectName; public int Attributes; public IntPtr SecurityDescriptor; public IntPtr SecurityQualityOfService; }

    [DllImport("advapi32.dll")] static extern uint LsaOpenPolicy(IntPtr systemName, ref LSA_OBJECT_ATTRIBUTES attributes, int access, out IntPtr policy);
    [DllImport("advapi32.dll")] static extern uint LsaEnumerateAccountRights(IntPtr policy, byte[] sid, out IntPtr rights, out uint count);
    [DllImport("advapi32.dll")] static extern uint LsaAddAccountRights(IntPtr policy, byte[] sid, LSA_UNICODE_STRING[] rights, uint count);
    [DllImport("advapi32.dll")] static extern uint LsaClose(IntPtr handle);
    [DllImport("advapi32.dll")] static extern uint LsaFreeMemory(IntPtr buffer);
    [DllImport("advapi32.dll")] static extern int LsaNtStatusToWinError(uint status);

    const int POLICY_CREATE_ACCOUNT = 0x10;
    const int POLICY_LOOKUP_NAMES = 0x800;
    const uint STATUS_OBJECT_NAME_NOT_FOUND = 0xC0000034;

    static byte[] SidBytes(string sid) {
        var s = new SecurityIdentifier(sid);
        var bytes = new byte[s.BinaryLength];
        s.GetBinaryForm(bytes, 0);
        return bytes;
    }

    static IntPtr Open(int access) {
        var attributes = new LSA_OBJECT_ATTRIBUTES();
        attributes.Length = Marshal.SizeOf(typeof(LSA_OBJECT_ATTRIBUTES));
        IntPtr policy;
        uint status = LsaOpenPolicy(IntPtr.Zero, ref attributes, access, out policy);
        if (status != 0) throw new Win32Exception(LsaNtStatusToWinError(status));
        return policy;
    }

    public static string[] Rights(string sid) {
        IntPtr policy = Open(POLICY_LOOKUP_NAMES);
        try {
            IntPtr buffer;
            uint count;
            uint status = LsaEnumerateAccountRights(policy, SidBytes(sid), out buffer, out count);
            if (status == STATUS_OBJECT_NAME_NOT_FOUND) return new string[0];
            if (status != 0) throw new Win32Exception(LsaNtStatusToWinError(status));
            var list = new List<string>();
            int size = Marshal.SizeOf(typeof(LSA_UNICODE_STRING));
            for (int i = 0; i < count; i++) {
                var item = (LSA_UNICODE_STRING)Marshal.PtrToStructure(new IntPtr(buffer.ToInt64() + i * size), typeof(LSA_UNICODE_STRING));
                list.Add(Marshal.PtrToStringUni(item.Buffer, item.Length / 2));
            }
            LsaFreeMemory(buffer);
            return list.ToArray();
        } finally {
            LsaClose(policy);
        }
    }

    public static void Add(string sid, string right) {
        IntPtr policy = Open(POLICY_LOOKUP_NAMES | POLICY_CREATE_ACCOUNT);
        IntPtr text = Marshal.StringToHGlobalUni(right);
        try {
            var item = new LSA_UNICODE_STRING();
            item.Buffer = text;
            item.Length = (ushort)(right.Length * 2);
            item.MaximumLength = (ushort)(right.Length * 2 + 2);
            uint status = LsaAddAccountRights(policy, SidBytes(sid), new LSA_UNICODE_STRING[] { item }, 1);
            if (status != 0) throw new Win32Exception(LsaNtStatusToWinError(status));
        } finally {
            Marshal.FreeHGlobal(text);
            LsaClose(policy);
        }
    }
}
'@
}
