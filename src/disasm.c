#include "disasm.h"
#include <stdio.h>
#include <string.h>

#include <inttypes.h>

static void fmt_mem(const MemRef *m, int bits, char *out, size_t n) {
    const char *ptr_str;
    switch (bits) {
        case 8:  ptr_str = "byte ptr";  break;
        case 16: ptr_str = "word ptr";  break;
        case 32: ptr_str = "dword ptr"; break;
        case 64: ptr_str = "qword ptr"; break;
        default: ptr_str = "?? ptr";    break;
    }

    // base: "rbx" hoặc ""
    const char *base = m->has_base ? reg_name(m->base, 64) : "";

    // index: " + rcx*4", "rcx*4" (không base), "rcx" (scale 1), hoặc ""
    char index[24] = "";
    if (m->has_index) {
        const char *sep = m->has_base ? " + " : "";
        if (m->scale != 1)
            snprintf(index, sizeof index, "%s%s*%d", sep, reg_name(m->index, 64), (int)m->scale);
        else
            snprintf(index, sizeof index, "%s%s", sep, reg_name(m->index, 64));
    }

    // disp: " + 8", " - 8", "4096" (không base/index), hoặc ""
    char disp[32] = "";
    int64_t d = (int64_t)m->disp;
    if (!m->has_base && !m->has_index)
        snprintf(disp, sizeof disp, "%" PRId64, d);
    else if (d > 0)
        snprintf(disp, sizeof disp, " + %" PRId64, d);
    else if (d < 0)
        snprintf(disp, sizeof disp, " - %" PRIu64, (uint64_t)0 - (uint64_t)d);

    snprintf(out, n, "%s [%s%s%s]", ptr_str, base, index, disp);
}

const char *reg_name(Reg r, int bits){
    switch(r){
        case RAX:
            if(bits == 8)        return "al";
            else if(bits == 16)  return "ax";
            else if(bits == 32)  return "eax";
            else if(bits == 64)  return "rax";
            else return NULL;
        case RBX:
            if(bits == 8)        return "bl";
            else if(bits == 16)  return "bx";
            else if(bits == 32)  return "ebx";
            else if(bits == 64)  return "rbx";
            else return NULL;
        case RCX:
            if(bits == 8)   return "cl";
            else if(bits == 16)  return "cx";
            else if(bits == 32)  return "ecx";
            else if(bits == 64)  return "rcx";
            else return NULL;
        case RDX:
            if(bits == 8)   return "dl";
            else if(bits == 16)  return "dx";
            else if(bits == 32)  return "edx";
            else if(bits == 64)  return "rdx";
            else return NULL;
        case RSI:
            if(bits == 8)   return "sil";
            else if(bits == 16)  return "si";
            else if(bits == 32)  return "esi";
            else if(bits == 64)  return "rsi";
            else return NULL;
        case RSP:
            if(bits == 8)   return "spl";
            else if(bits == 16)  return "sp";
            else if(bits == 32)  return "esp";
            else if(bits == 64)  return "rsp";
            else return NULL;
        case RBP:
            if(bits == 8)   return "bpl";
            else if(bits == 16)  return "bp";
            else if(bits == 32)  return "ebp";
            else if(bits == 64)  return "rbp";
            else return NULL;
        case RDI:
            if(bits == 8)   return "dil";
            else if(bits == 16)  return "di";
            else if(bits == 32)  return "edi";
            else if(bits == 64)  return "rdi";
            else return NULL;
        case R8:
            if(bits == 8)   return "r8b";
            else if(bits == 16)  return "r8w";
            else if(bits == 32)  return "r8d";
            else if(bits == 64)  return "r8";
            else return NULL;
        case R9:
            if(bits == 8)   return "r9b";
            else if(bits == 16)  return "r9w";
            else if(bits == 32)  return "r9d";
            else if(bits == 64)  return "r9";
            else return NULL;
        case R10:
            if(bits == 8)   return "r10b";
            else if(bits == 16)  return "r10w";
            else if(bits == 32)  return "r10d";
            else if(bits == 64)  return "r10";
            else return NULL;
        case R11:
            if(bits == 8)   return "r11b";
            else if(bits == 16)  return "r11w";
            else if(bits == 32)  return "r11d";
            else if(bits == 64)  return "r11";
            else return NULL;
        case R12:
            if(bits == 8)   return "r12b";
            else if(bits == 16)  return "r12w";
            else if(bits == 32)  return "r12d";
            else if(bits == 64)  return "r12";
            else return NULL;
        case R13:
            if(bits == 8)   return "r13b";
            else if(bits == 16)  return "r13w";
            else if(bits == 32)  return "r13d";
            else if(bits == 64)  return "r13";
            else return NULL;
        case R14:
            if(bits == 8)   return "r14b";
            else if(bits == 16)  return "r14w";
            else if(bits == 32)  return "r14d";
            else if(bits == 64)  return "r14";
            else return NULL;
        case R15:
            if(bits == 8)   return "r15b";
            else if(bits == 16)  return "r15w";
            else if(bits == 32)  return "r15d";
            else if(bits == 64)  return "r15";
            else return NULL;
        default:
            return NULL;
    }
}

static const char *opcode_to_string(Opcode o){
    switch (o) {
        case OP_MOV:   return "mov";
        case OP_MOVZX: return "movzx";
        case OP_LEA:   return "lea";
        case OP_ADD:   return "add";
        case OP_SUB:   return "sub";
        case OP_CMP:   return "cmp";
        case OP_IMUL:  return "imul";
        case OP_JMP:   return "jmp";
        case OP_JCC:   return "j";
        case OP_HLT:   return "hlt";
        default:       return "unknown";
    }
}

static const char *cc_to_string(Cond c){
    switch (c) {
        case CC_E:  return "e";
        case CC_NE: return "ne";
        case CC_B:  return "b";
        case CC_AE: return "ae";
        case CC_BE: return "be";
        case CC_A:  return "a";
        case CC_L:  return "l";
        case CC_GE: return "ge";
        case CC_LE: return "le";
        case CC_G:  return "g";
        default:    return NULL;
    }
}
int fmt_inst(const Inst *in, char *buf, size_t n){
    OperandKind dst_operand_kind = in->dst.kind;
    OperandKind src_operand_kind = in->src.kind;

    const char *opcode_part = opcode_to_string(in->op);
    if (!opcode_part) return -1;
    if (in->op == OP_HLT) return snprintf(buf, n, "hlt");
    if (in->op == OP_JMP) return snprintf(buf, n, "jmp L%lld", (long long)in->dst.imm);
    if (in->op == OP_JCC) {
        const char *cc = cc_to_string(in->cond);
        if (!cc) return -1;
        return snprintf(buf, n, "j%s L%lld", cc, (long long)in->dst.imm);
    }
    char dst_part[48], src_part[48];
    if (dst_operand_kind == OPND_MEM) {
        fmt_mem(&in->dst.mem, in->dst.bits, dst_part, sizeof dst_part);
        
    }   
    else{
        snprintf(dst_part, sizeof(dst_part), "%s", reg_name(in->dst.reg, in->dst.bits));
    }

    if(src_operand_kind == OPND_MEM){
        fmt_mem(&in->src.mem, in->src.bits, src_part, sizeof src_part);
    }
    else if(src_operand_kind == OPND_IMM){
        snprintf(src_part, sizeof(src_part), "%lld", in->src.imm);
    }
    else{
        snprintf(src_part, sizeof(src_part), "%s", reg_name(in->src.reg, in->src.bits));
    }
    

    return snprintf(buf, n, "%s %s, %s", opcode_part, dst_part, src_part);
}