# ==== Makefile cho cpu-sim ====
# Dùng: mingw32-make          -> build chương trình chính + mọi test
#       mingw32-make run      -> build + chạy build/cpu-sim.exe (app/main.c)
#       mingw32-make test     -> build + chạy mọi test
#       mingw32-make test_s1  -> build + chạy riêng tests/test_s1.c
#       mingw32-make clean    -> xoá build/
# LƯU Ý: các dòng lệnh dưới target phải thụt bằng TAB, không phải dấu cách.

CC     := gcc
CFLAGS := -std=c11 -Wall -Wextra -g -Iinclude -MMD -MP
# -Iinclude : tìm header trong include/
# -MMD -MP  : sinh file .d ghi phụ thuộc header -> sửa cpu.h là tự build lại

# ---- Tự tìm file bằng wildcard ----
SRC       := $(wildcard src/*.c)
OBJ       := $(patsubst src/%.c,build/obj/%.o,$(SRC))
TESTS     := $(wildcard tests/test_*.c)
TEST_OBJ  := $(patsubst tests/%.c,build/obj/tests/%.o,$(TESTS))
TEST_EXE  := $(patsubst tests/%.c,build/%.exe,$(TESTS))
TEST_NAME := $(patsubst tests/%.c,%,$(TESTS))

# ---- Lệnh shell khác nhau giữa cmd (Windows) và sh ----
ifeq ($(OS),Windows_NT)
  FIXPATH   = $(subst /,\,$(1))
  MKDIR     = if not exist "$(call FIXPATH,$(1))" mkdir "$(call FIXPATH,$(1))"
  RM_BUILD  = if exist build rmdir /s /q build
else
  FIXPATH   = $(1)
  MKDIR     = mkdir -p $(1)
  RM_BUILD  = rm -rf build
endif

# ---- Chương trình chính (không qua test) ----
# main nằm ở app/, KHÔNG ở src/ (src/ là lõi, link chung với mọi test)
TARGET   := build/cpu-sim.exe
APP_SRC  := $(wildcard app/*.c)
APP_OBJ  := $(patsubst app/%.c,build/obj/app/%.o,$(APP_SRC))

.PHONY: all test clean run $(TEST_NAME)
# Giữ lại .o (nếu không make coi là file trung gian và xoá -> lần sau build lại hết)
.SECONDARY: $(OBJ) $(TEST_OBJ) $(APP_OBJ)

all: $(TARGET) $(TEST_EXE)

$(TARGET): $(APP_OBJ) $(OBJ)
	@$(call MKDIR,$(@D))
	$(CC) $^ -o $@

build/obj/app/%.o: app/%.c
	@$(call MKDIR,$(@D))
	$(CC) $(CFLAGS) -c $< -o $@

run: $(TARGET)
	$(call FIXPATH,$<)

# Mỗi test = 1 file test + TOÀN BỘ object của lõi (lõi không có main)
build/%.exe: build/obj/tests/%.o $(OBJ)
	@$(call MKDIR,$(@D))
	$(CC) $^ -o $@

build/obj/%.o: src/%.c
	@$(call MKDIR,$(@D))
	$(CC) $(CFLAGS) -c $< -o $@

build/obj/tests/%.o: tests/%.c
	@$(call MKDIR,$(@D))
	$(CC) $(CFLAGS) -c $< -o $@

# Chạy lần lượt; test nào return khác 0 thì make dừng
define RUN_ONE
	$(call FIXPATH,$(1))

endef

test: $(TEST_EXE)
	$(foreach t,$(TEST_EXE),$(call RUN_ONE,$(t)))

# mingw32-make test_s1 -> build và chạy riêng một test
$(TEST_NAME): %: build/%.exe
	$(call FIXPATH,$<)

clean:
	$(RM_BUILD)

-include $(OBJ:.o=.d) $(TEST_OBJ:.o=.d) $(APP_OBJ:.o=.d)