// Tests web/api.c with gcc before it goes through emcc: `mingw32-make test_api`.
// Declarations are repeated here on purpose: this file sees api.c exactly as JS does,
// through the exported functions only.
#include <stdio.h>
#include <string.h>
#include <stdint.h>

int api_load_source(const char *src); int api_error_count(void); int api_error_line(int i);
const char *api_error_msg(int i); int api_inst_count(void); const char *api_inst_text(int i);
int api_inst_src_line(int i); int api_label_count(void); const char *api_label_name(int i);
int api_label_target(int i); void api_reset(void); int api_step(void); int api_run(int max_steps);
int api_reg_count(void); const char *api_reg_name(int r); uint32_t api_reg_lo(int r); uint32_t api_reg_hi(int r);
uint32_t api_rip(void); int api_flags(void); int api_halted(void); int api_fault(void); uint32_t api_steps(void);
const char *api_fault_name(int f); uint32_t api_mem_size(void); uint32_t api_mem_ptr(void);
int api_mem_byte(uint32_t addr); uint32_t api_mem_version(void); int api_access_count(void);
uint32_t api_access_addr(int i); int api_access_size(int i); int api_access_is_write(int i);

static int fails = 0;
static void ok(const char *m, int c) { printf("%s  %s\n", c ? "PASS" : "FAIL", m); fails += !c; }

// Same text as web/ui/src/engine/demos.ts.
static const char *DEMO[6] = {
    "# Tính 1 + 2 + ... + 10, kết quả ở eax\nmov eax, 0          # tổng = 0\nmov ecx, 1          # i = 1\n"
    "loop:\n    add eax, ecx    # tổng += i\n    add ecx, 1      # i++\n    cmp ecx, 10     # so sánh i với 10\n"
    "    jle loop        # i <= 10 thì lặp tiếp\nhlt\n",
    "# Little-endian: byte thấp nằm ở địa chỉ thấp\nmov dword [0x1000], 0x11223344\n"
    "movzx eax, byte [0x1000]   # eax = 0x44\nmovzx ecx, byte [0x1003]   # ecx = 0x11\nhlt\n",
    "# Quan sát cờ sau mỗi phép cộng 32-bit\nmov eax, -1           # eax = 0xFFFFFFFF\n"
    "add eax, 1            # = 0 -> ZF=1, CF=1, OF=0\nmov ecx, 0x7FFFFFFF   # số dương lớn nhất 32-bit\n"
    "add ecx, 1            # = 0x80000000 -> OF=1, SF=1, CF=0\nhlt\n",
    "# Bộ nhớ chỉ có 64 KiB (0x0000..0xFFFF)\nmov eax, 7\n"
    "mov eax, dword [0xFFFE]   # cần 4 byte 0xFFFE..0x10001 -> MEM_OOB\nhlt\n",
    "# Không bao giờ tới hlt\nstart:\n    jmp start\n",
    "# Mô phỏng prologue/epilogue của một hàm (chưa có push/pop/call)\nmov rsp, 0x8000\nmov rbp, rsp\n"
    "sub rsp, 32\nmov qword [rbp - 8], 100\nmov qword [rbp - 16], 23\nmov rax, 0x1122334455667788\n"
    "mov qword [rsp], rax\nmov rax, qword [rbp - 8]\nadd rax, qword [rbp - 16]\nmov qword [rbp - 24], rax\n"
    "lea rdx, [rbp - 24]\nmov rsp, rbp\nhlt\n",
};

static uint64_t reg64(int r) { return ((uint64_t)api_reg_hi(r) << 32) | api_reg_lo(r); }

static int access_is(int i, uint32_t addr, int size, int write) {
    return api_access_addr(i) == addr && api_access_size(i) == size && api_access_is_write(i) == write;
}

int main(void) {
    // --- before any load ---
    ok("chua nap: step/run no-op", api_step() == 0 && api_run(10) == 0 && api_steps() == 0);
    ok("chua nap: 0 lenh, 0 label, 0 loi", api_inst_count() == 0 && api_label_count() == 0 && api_error_count() == 0);
    ok("chua nap: text \"\"", api_inst_text(0)[0] == '\0' && api_inst_src_line(0) == 0);

    // --- demo 0 ---
    ok("nap demo 0", api_load_source(DEMO[0]) == 0 && api_inst_count() == 7 && api_error_count() == 0);
    ok("text lenh 0", strcmp(api_inst_text(0), "mov eax, 0") == 0);
    ok("text jle loop", strcmp(api_inst_text(5), "jle loop") == 0);
    ok("text hlt", strcmp(api_inst_text(6), "hlt") == 0);
    ok("text ngoai -> \"\"", api_inst_text(7)[0] == '\0' && api_inst_text(-1)[0] == '\0');
    ok("src_line 2..9", api_inst_src_line(0) == 2 && api_inst_src_line(2) == 5 && api_inst_src_line(6) == 9
       && api_inst_src_line(7) == 0);
    ok("label loop -> 2", api_label_count() == 1 && strcmp(api_label_name(0), "loop") == 0 && api_label_target(0) == 2
       && api_label_name(1)[0] == '\0');
    ok("step 1 -> rip 1", api_step() == 0 && api_rip() == 1 && api_steps() == 1);
    ok("run -> 55, halted", api_run(1000) == 0 && api_reg_lo(0) == 55 && api_halted() && api_steps() == 43);
    uint32_t s = api_steps();
    ok("step sau halt khong dem", api_step() == 0 && api_steps() == s);
    ok("reset", (api_reset(), api_rip() == 0 && api_steps() == 0 && !api_halted() && api_reg_lo(0) == 0));
    ok("hi = 0 sau ghi 32-bit", (api_run(1000), api_reg_hi(0) == 0));

    // --- parse error keeps the old program and CPU state ---
    api_load_source(DEMO[0]);
    api_step();
    api_step();
    int n = api_load_source("mov eax\nmov ebx, 1 ; x\njmp nope\nhlt");
    ok("loi parse -> 3 loi, dong 1,2,3", n == 3 && api_error_count() == 3 && api_error_line(0) == 1
       && api_error_line(1) == 2 && api_error_line(2) == 3);
    ok("thong bao loi", strcmp(api_error_msg(0), "mov cần 2 toán hạng (đang có 1)") == 0
       && strstr(api_error_msg(2), "nope") != NULL && api_error_msg(3)[0] == '\0' && api_error_line(3) == 0);
    ok("loi -> bo chuong trinh + reset CPU", api_inst_count() == 0 && api_steps() == 0 && api_rip() == 0
       && api_step() == 0 && api_steps() == 0);
    ok("nap lai thanh cong -> xoa loi", api_load_source(DEMO[0]) == 0 && api_error_count() == 0 && api_steps() == 0);

    // --- demo 1: little-endian + accesses + mem_version ---
    api_load_source(DEMO[1]);
    uint32_t v0 = api_mem_version();
    ok("ghi dword -> 1 access ghi", api_step() == 0 && api_access_count() == 1 && access_is(0, 0x1000, 4, 1));
    uint32_t v1 = api_mem_version();
    ok("ghi -> mem_version doi", v1 != v0);
    ok("movzx byte -> 1 access doc", api_step() == 0 && api_access_count() == 1 && access_is(0, 0x1000, 1, 0));
    ok("chi doc -> mem_version giu", api_mem_version() == v1);
    api_run(100);
    ok("little-endian", api_mem_byte(0x1000) == 0x44 && api_mem_byte(0x1003) == 0x11 && api_reg_lo(0) == 0x44
       && api_reg_lo(1) == 0x11);
    ok("hlt -> access rong", api_access_count() == 0);
    ok("access ngoai -> 0", api_access_addr(0) == 0 && api_access_size(-1) == 0 && api_access_is_write(5) == 0);
    ok("mem ngoai -> -1", api_mem_byte(api_mem_size()) == -1 && api_mem_size() == 65536);
    uint32_t v2 = api_mem_version();
    api_reset();
    ok("reset -> mem_version doi, mem xoa", api_mem_version() != v2 && api_mem_byte(0x1000) == 0);

    // --- add dword [x], 1: read then write ---
    api_load_source("add dword [0x1000], 1\nhlt");
    ok("add dword [x],1 -> doc roi ghi", api_step() == 0 && api_access_count() == 2 && access_is(0, 0x1000, 4, 0)
       && access_is(1, 0x1000, 4, 1));

    // --- demo 2: flags ---
    api_load_source(DEMO[2]);
    api_step();
    api_step();
    ok("0xFFFFFFFF+1: ZF CF", api_flags() == (1 | 4));
    api_run(100);
    ok("0x7FFFFFFF+1: SF OF", api_flags() == (2 | 8));

    // --- demo 3: fault ---
    api_load_source(DEMO[3]);
    int f = api_run(100);
    ok("fault MEM_OOB", strcmp(api_fault_name(f), "MEM_OOB") == 0 && api_fault() == f);
    ok("rip o lenh loi, eax=7, access rong", api_rip() == 1 && api_reg_lo(0) == 7 && !api_halted()
       && api_access_count() == 0 && api_steps() == 1);

    // --- demo 4: step limit ---
    api_load_source(DEMO[4]);
    ok("vong vo han -> STEP_LIMIT", strcmp(api_fault_name(api_run(200)), "STEP_LIMIT") == 0 && api_steps() == 200
       && api_fault() == 6);
    ok("text jmp start", strcmp(api_inst_text(0), "jmp start") == 0);

    // --- demo 5: stack frame ---
    api_load_source(DEMO[5]);
    ok("demo 5 nap 13 lenh", api_inst_count() == 13);
    ok("demo 5 run", api_run(100) == 0 && api_halted() && reg64(0) == 123 && reg64(4) == 0x8000 && reg64(5) == 0x8000
       && reg64(2) == 0x7FE8);
    ok("demo 5 rax hi/lo", (api_load_source("mov rax, 0x1122334455667788\nhlt"), api_run(10),
       api_reg_hi(0) == 0x11223344u && api_reg_lo(0) == 0x55667788u));

    // --- jumps without a label keep "L<n>"; numeric jump to a labelled index uses the label ---
    api_load_source("jmp 99\nhlt");
    ok("jmp 99 -> text L99, BAD_RIP", strcmp(api_inst_text(0), "jmp L99") == 0 && api_run(10) == 5 && api_rip() == 99);
    api_load_source("x:\njng x\nhlt");
    ok("jng -> in ten chuan jle", strcmp(api_inst_text(0), "jle x") == 0);

    // --- names ---
    ok("ten thanh ghi", api_reg_count() == 16 && strcmp(api_reg_name(0), "rax") == 0
       && strcmp(api_reg_name(15), "r15") == 0 && api_reg_name(16)[0] == '\0');
    static const char *names[] = { "NONE", "MEM_OOB", "BAD_WIDTH", "BAD_OPERAND", "BAD_OPCODE", "BAD_RIP", "STEP_LIMIT" };
    int names_ok = 1;
    for(int i = 0; i < 7; i++){
        names_ok = names_ok && strcmp(api_fault_name(i), names[i]) == 0;
    }
    ok("ten fault day du", names_ok && strcmp(api_fault_name(42), "FAULT_42") == 0);
    ok("mem_ptr khac 0", api_mem_ptr() != 0);

    printf(fails ? "\n%d FAIL\n" : "\nALL PASS\n", fails);
    return fails != 0;
}
