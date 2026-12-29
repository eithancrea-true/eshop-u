@ Luma3DS extended system calls (same layout as Rosalina's csvc.s)
    .arm
    .section .text.svcMapProcessMemoryEx, "ax", %progbits
    .global svcMapProcessMemoryEx
    .type svcMapProcessMemoryEx, %function
svcMapProcessMemoryEx:
    push {r4, r5, r6}
    ldr r4, [sp, #12]
    ldr r5, [sp, #16]
    mov r6, r0
    mov r0, #0xFFFFFFF2
    svc 0xA0
    pop {r4, r5, r6}
    bx lr

    .section .text.svcUnmapProcessMemoryEx, "ax", %progbits
    .global svcUnmapProcessMemoryEx
    .type svcUnmapProcessMemoryEx, %function
svcUnmapProcessMemoryEx:
    svc 0xA1
    bx lr

    .section .text.svcFlushEntireDataCache, "ax", %progbits
    .global svcFlushEntireDataCache
    .type svcFlushEntireDataCache, %function
svcFlushEntireDataCache:
    svc 0x92
    bx lr
