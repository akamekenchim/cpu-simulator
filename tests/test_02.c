#include <stdio.h>
#include <inttypes.h>
#include "cpu.h"
#include "alu.h"

static int fails = 0;

static void check(const char *name, const Cpu *c, uint64_t got, uint64_t want,
                  int zf, int sf, int cf, int of) {
    int ok = got == want && c->zf == zf && c->sf == sf && c->cf == cf && c->of == of;
    printf("%s  %-30s got=0x%" PRIx64 " Z%d S%d C%d O%d\n", ok ? "PASS" : "FAIL",
           name, got, c->zf, c->sf, c->cf, c->of);
    if (!ok) {
        fails++;
        printf("      want=0x%" PRIx64 " Z%d S%d C%d O%d\n", want, zf, sf, cf, of);
    }
}

int main(void) {
    Cpu c;
    cpu_init(&c);
    uint64_t r;

    // --- add 32 ---
    c.zf = c.sf = c.cf = c.of = true;            // cờ cũ phải bị xoá
    r = alu_add(&c, 5, 3, 32);                   check("add32 5+3 (xoa co cu)", &c, r, 8, 0,0,0,0);
    r = alu_add(&c, 0xFFFFFFFF, 1, 32);          check("add32 0xFFFFFFFF+1", &c, r, 0, 1,0,1,0);
    r = alu_add(&c, 0x7FFFFFFF, 1, 32);          check("add32 INT_MAX+1", &c, r, 0x80000000, 0,1,0,1);
    r = alu_add(&c, 0x80000000, 0x80000000, 32); check("add32 INT_MIN+INT_MIN", &c, r, 0, 1,0,1,1);
    r = alu_add(&c, 0xFFFFFFFF, 0xFFFFFFFF, 32); check("add32 -1 + -1", &c, r, 0xFFFFFFFE, 0,1,1,0);
    r = alu_add(&c, 0x100000005ULL, 3, 32);      check("add32 rac bit cao", &c, r, 8, 0,0,0,0);

    // --- sub 32 ---
    r = alu_sub(&c, 5, 5, 32);                   check("sub32 5-5", &c, r, 0, 1,0,0,0);
    r = alu_sub(&c, 3, 5, 32);                   check("sub32 3-5", &c, r, 0xFFFFFFFE, 0,1,1,0);
    r = alu_sub(&c, 0x80000000, 1, 32);          check("sub32 INT_MIN-1", &c, r, 0x7FFFFFFF, 0,0,0,1);
    r = alu_sub(&c, 0, 0x80000000, 32);          check("sub32 0-INT_MIN", &c, r, 0x80000000, 0,1,1,1);
    r = alu_sub(&c, 0xFFFFFFFF, 1, 32);          check("sub32 -1-1", &c, r, 0xFFFFFFFE, 0,1,0,0);

    // --- 8 / 16 bit ---
    r = alu_add(&c, 0x7F, 1, 8);                 check("add8 0x7F+1", &c, r, 0x80, 0,1,0,1);
    r = alu_add(&c, 0xFF, 1, 8);                 check("add8 0xFF+1", &c, r, 0, 1,0,1,0);
    r = alu_sub(&c, 0x8000, 1, 16);              check("sub16 0x8000-1", &c, r, 0x7FFF, 0,0,0,1);

    // --- 64 bit ---
    r = alu_add(&c, UINT64_MAX, 1, 64);          check("add64 MAX+1", &c, r, 0, 1,0,1,0);
    r = alu_add(&c, INT64_MAX, 1, 64);           check("add64 INT64_MAX+1", &c, r, 0x8000000000000000ULL, 0,1,0,1);
    r = alu_sub(&c, 0, 1, 64);                   check("sub64 0-1", &c, r, UINT64_MAX, 0,1,1,0);

    // --- cmp: chỉ đặt cờ, không đổi thanh ghi ---
    reg_write(&c, RAX, 32, 3);
    alu_cmp(&c, reg_read(&c, RAX, 32), 5, 32);   check("cmp32 3,5 giu eax", &c, reg_read(&c, RAX, 64), 3, 0,1,1,0);
    alu_cmp(&c, 7, 7, 32);                       check("cmp32 7,7", &c, 7, 7, 1,0,0,0);

    printf(fails ? "\n%d test FAIL\n" : "\nALL PASS\n", fails);
    return fails != 0;
}