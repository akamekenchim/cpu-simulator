// Test api.c bằng gcc trước khi đưa lên emcc:
// gcc -Iinclude -Itests src/*.c web/api.c web/test_api_native.c -o build/test_api.exe
#include <stdio.h>
#include <string.h>
#include <stdint.h>

int api_load_demo(int); void api_reset(void); int api_step(void); int api_run(int);
uint32_t api_reg_lo(int); uint32_t api_reg_hi(int); uint32_t api_rip(void);
int api_flags(void); int api_halted(void); int api_fault(void); uint32_t api_steps(void);
const char *api_fault_name(int); int api_mem_byte(uint32_t); uint32_t api_mem_size(void);
int api_inst_count(void); const char *api_inst_text(int); const char *api_reg_name(int);

static int fails = 0;
static void ok(const char *m, int c) { printf("%s %s\n", c ? "PASS" : "FAIL", m); fails += !c; }

int main(void) {
    ok("id sai -> -1", api_load_demo(99) == -1);
    ok("chua nap: step no-op", api_step() == 0 && api_inst_count() == 0);

    ok("nap demo 0", api_load_demo(0) == 0 && api_inst_count() == 7);
    ok("text lenh 0", strcmp(api_inst_text(0), "mov eax, 0") == 0);
    ok("text ngoai -> \"\"", api_inst_text(7)[0] == '\0' && api_inst_text(-1)[0] == '\0');
    ok("step 1 -> rip 1", api_step() == 0 && api_rip() == 1 && api_steps() == 1);
    ok("run -> 55, halted", api_run(1000) == 0 && api_reg_lo(0) == 55 && api_halted());
    uint32_t s = api_steps();
    ok("step sau halt khong dem", api_step() == 0 && api_steps() == s);
    ok("reset", (api_reset(), api_rip() == 0 && api_steps() == 0 && !api_halted()));

    api_load_demo(1); api_run(100);
    ok("little-endian", api_mem_byte(0x1000) == 0x44 && api_mem_byte(0x1003) == 0x11 && api_reg_lo(0) == 0x44);
    ok("mem ngoai -> -1", api_mem_byte(api_mem_size()) == -1);

    api_load_demo(2); api_step(); api_step();
    ok("0xFFFFFFFF+1: ZF CF", api_flags() == (1 | 4));
    api_run(100);
    ok("0x7FFFFFFF+1: SF OF", api_flags() == (2 | 8));

    api_load_demo(3);
    int f = api_run(100);
    ok("fault MEM_OOB", strcmp(api_fault_name(f), "MEM_OOB") == 0 && api_fault() == f);
    ok("rip o lenh loi, eax=7", api_rip() == 1 && api_reg_lo(0) == 7 && !api_halted());

    api_load_demo(4);
    ok("vong vo han -> STEP_LIMIT", strcmp(api_fault_name(api_run(500)), "STEP_LIMIT") == 0 && api_steps() == 500);

    api_load_demo(0);
    api_run(1000);
    ok("hi = 0 sau ghi 32-bit", api_reg_hi(0) == 0);
    ok("ten thanh ghi", strcmp(api_reg_name(15), "r15") == 0 && api_reg_name(16)[0] == '\0');

    printf(fails ? "\n%d FAIL\n" : "\nALL PASS\n", fails);
    return fails != 0;
}