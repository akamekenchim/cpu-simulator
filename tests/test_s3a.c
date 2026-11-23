#include <stdio.h>
#include <inttypes.h>
#include "cpu.h"
#include "mem.h"

static int fails = 0;
static void ok(const char *name, int cond) {
    printf("%s  %s\n", cond ? "PASS" : "FAIL", name);
    if (!cond) fails++;
}

int main(void) {
    static Cpu c;              // ~64 KiB: để static cho khỏi chiếm stack
    cpu_init(&c);
    uint64_t v;

    // --- little-endian ---
    ok("write32 tra NONE",           mem_write(&c, 0x100, 4, 0x11223344) == FAULT_NONE);
    ok("byte thap o dia chi thap",   c.mem[0x100] == 0x44 && c.mem[0x103] == 0x11);
    ok("read32",                     mem_read(&c, 0x100, 4, &v) == FAULT_NONE && v == 0x11223344);
    ok("read16 lech can le",         mem_read(&c, 0x101, 2, &v) == FAULT_NONE && v == 0x2233);
    mem_write(&c, 0x104, 4, 0xAABBCCDD);
    ok("read64 ghep 2 lan ghi",      mem_read(&c, 0x100, 8, &v) == FAULT_NONE && v == 0xAABBCCDD11223344ULL);
    ok("read8 0xAA khong bi am",     mem_read(&c, 0x107, 1, &v) == FAULT_NONE && v == 0xAA);
    mem_write(&c, 0x102, 1, 0x1FF);  // chỉ byte thấp 0xFF được ghi
    ok("write8 khong dung hang xom", c.mem[0x101] == 0x33 && c.mem[0x102] == 0xFF && c.mem[0x103] == 0x11);

    // --- fault ---
    c.mem[MEM_SIZE - 2] = 0x5A;
    c.mem[MEM_SIZE - 1] = 0x5B;
    ok("write vuot cuoi -> OOB",     mem_write(&c, MEM_SIZE - 2, 4, 0) == FAULT_MEM_OOB);
    ok("write loi: khong ghi do",    c.mem[MEM_SIZE - 2] == 0x5A && c.mem[MEM_SIZE - 1] == 0x5B);
    v = 0x1234;
    ok("read vuot cuoi -> OOB",      mem_read(&c, MEM_SIZE - 2, 4, &v) == FAULT_MEM_OOB);
    ok("read loi: *out giu nguyen",  v == 0x1234);
    ok("read 2 byte cuoi cung OK",   mem_read(&c, MEM_SIZE - 2, 2, &v) == FAULT_NONE && v == 0x5B5A);
    ok("addr ~UINT64_MAX -> OOB",    mem_read(&c, UINT64_MAX - 1, 4, &v) == FAULT_MEM_OOB);
    ok("width 3 -> BAD_WIDTH",       mem_read(&c, 0, 3, &v) == FAULT_BAD_WIDTH);

    // --- AGU ---
    reg_write(&c, RBX, 64, 0x1000);
    reg_write(&c, RCX, 64, 3);
    MemRef m1 = { .has_base = true, .base = RBX, .has_index = true, .index = RCX, .scale = 4, .disp = 8 };
    ok("[rbx + rcx*4 + 8] = 0x1014", ea_calc(&c, &m1) == 0x1014);
    MemRef m2 = { .has_base = true, .base = RBX, .disp = -8 };
    ok("[rbx - 8] = 0xFF8",          ea_calc(&c, &m2) == 0xFF8);
    MemRef m3 = { .has_index = true, .index = RCX, .scale = 8, .disp = 0x200 };
    ok("[rcx*8 + 0x200] khong base", ea_calc(&c, &m3) == 0x218);
    MemRef m4 = { .disp = -1 };
    ok("[-1] quan ve UINT64_MAX",    ea_calc(&c, &m4) == UINT64_MAX);
    reg_write(&c, RBX, 32, 0xFFFFFFFF);   // ghi ebx -> rbx = 0x00000000FFFFFFFF
    MemRef m5 = { .has_base = true, .base = RBX, .disp = 1 };
    ok("base doc du 64-bit",         ea_calc(&c, &m5) == 0x100000000ULL);
    ok("AGU tinh dia chi ngoai vung, khong fault (nhu lea)", ea_calc(&c, &m4) == UINT64_MAX);

    printf(fails ? "\n%d test FAIL\n" : "\nALL PASS\n", fails);
    return fails != 0;
}