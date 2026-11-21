#include <stdio.h>
#include "cpu.h"

static int fails = 0;
#define CHECK(c) do { if (!(c)) { printf("FAIL line %d: %s\n", __LINE__, #c); fails++; } } while (0)

int main(void) {
    Cpu c;
    cpu_init(&c);
    CHECK(reg_read(&c, RAX, 64) == 0);
    CHECK(c.rip == 0 && !c.zf && !c.sf && !c.cf && !c.of);

    reg_write(&c, RAX, 64, 0xFFFFFFFFFFFFFFFFULL);       // như: mov rax, -1; mov eax, 1
    reg_write(&c, RAX, 32, 1);
    CHECK(reg_read(&c, RAX, 64) == 0x1ULL);

    reg_write(&c, RAX, 64, 0xFFFFFFFFFFFFFFFFULL);       // như: mov rax, -1; mov ax, 1
    reg_write(&c, RAX, 16, 1);
    CHECK(reg_read(&c, RAX, 64) == 0xFFFFFFFFFFFF0001ULL);

    reg_write(&c, RAX, 64, 0xFFFFFFFFFFFFFFFFULL);       // như: mov rax, -1; mov al, 1
    reg_write(&c, RAX, 8, 1);
    CHECK(reg_read(&c, RAX, 64) == 0xFFFFFFFFFFFFFF01ULL);

    reg_write(&c, RBX, 64, 0x1122334455667788ULL);
    CHECK(reg_read(&c, RBX, 32) == 0x55667788ULL);
    CHECK(reg_read(&c, RBX, 16) == 0x7788ULL);
    CHECK(reg_read(&c, RBX, 8)  == 0x88ULL);

    reg_write(&c, RCX, 64, 0);                            // bit thừa bị cắt
    reg_write(&c, RCX, 8, 0x1FF);
    CHECK(reg_read(&c, RCX, 64) == 0xFFULL);

    reg_write(&c, RDX, 32, 0xFFFFFFFFFFFFFFFFULL);       // 32 bit cao của value bị cắt
    CHECK(reg_read(&c, RDX, 64) == 0xFFFFFFFFULL);

    reg_write(&c, R15, 64, 7);                            // các thanh ghi độc lập nhau
    CHECK(reg_read(&c, R14, 64) == 0);
    CHECK(reg_read(&c, R15, 64) == 7);

    puts(fails ? "FAIL" : "PASS");
    return fails != 0;
}