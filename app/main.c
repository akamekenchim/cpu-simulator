#include <stdio.h>
#include "run.h"
#include "disasm.h"
// D:\DevTools\emsdk\emsdk_env.ps1
int main(){
    MemRef mem = {0};
    Operand dst = {OPND_REG, 64, RAX, 0, mem};
    Operand src = {OPND_REG, 64, RCX, 0, mem};

    Inst in = {
        OP_ADD,
        CC_BE,
        dst,
        src
    };
    char buf[100];
    printf("hello world");
    fmt_inst(&in, buf, 100);
    printf("disasm: %s", buf);
}