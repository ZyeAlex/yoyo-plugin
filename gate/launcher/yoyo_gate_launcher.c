/*
 * yoyo-gate SFX launcher (Windows)
 *
 * Layout:
 *   [launcher PE][u32 env_len LE][env][u32 exe_len LE][exe][MAGIC 16B][u32 pe_size LE]
 *
 * pe_size = launcher PE 大小。从文件末尾读 footer，不在镜像内搜索 MAGIC。
 */
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdlib.h>
#include <string.h>

#define MAGIC_LEN 16
#define FOOTER_LEN (MAGIC_LEN + 4)

static int die(const wchar_t *msg) {
  MessageBoxW(NULL, msg, L"yoyo-gate", MB_OK | MB_ICONERROR);
  return 1;
}

static int die_le(const wchar_t *msg, DWORD err) {
  wchar_t buf[512];
  wsprintfW(buf, L"%s\n错误码: %lu", msg, (unsigned long)err);
  return die(buf);
}

static void fill_magic(BYTE out[MAGIC_LEN]) {
  /* 16 字节标记；逐字节写入，避免编译进可被误匹配的长字面量（与 pack.py 一致） */
  out[0] = 'Y';
  out[1] = 'O';
  out[2] = 'Y';
  out[3] = 'O';
  out[4] = 'G';
  out[5] = 'A';
  out[6] = 'T';
  out[7] = 'E';
  out[8] = 'P';
  out[9] = 'A';
  out[10] = 'C';
  out[11] = 'K';
  out[12] = '0';
  out[13] = '0';
  out[14] = '1';
  out[15] = 0x01;
}

static DWORD read_u32_le(const BYTE *p) {
  return (DWORD)p[0] | ((DWORD)p[1] << 8) | ((DWORD)p[2] << 16) | ((DWORD)p[3] << 24);
}

static int read_self(BYTE **out, DWORD *out_len) {
  wchar_t path[MAX_PATH];
  if (!GetModuleFileNameW(NULL, path, MAX_PATH)) return 0;
  HANDLE h = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
  if (h == INVALID_HANDLE_VALUE) return 0;
  DWORD size = GetFileSize(h, NULL);
  if (size == INVALID_FILE_SIZE || size < 64) {
    CloseHandle(h);
    return 0;
  }
  BYTE *buf = (BYTE *)malloc(size);
  if (!buf) {
    CloseHandle(h);
    return 0;
  }
  DWORD nread = 0;
  if (!ReadFile(h, buf, size, &nread, NULL) || nread != size) {
    free(buf);
    CloseHandle(h);
    return 0;
  }
  CloseHandle(h);
  *out = buf;
  *out_len = size;
  return 1;
}

static int write_file(const wchar_t *path, const BYTE *data, DWORD len) {
  HANDLE h = CreateFileW(path, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
  if (h == INVALID_HANDLE_VALUE) return 0;
  DWORD written = 0;
  BOOL ok = WriteFile(h, data, len, &written, NULL) && written == len;
  CloseHandle(h);
  return ok ? 1 : 0;
}

static int ensure_dir(const wchar_t *dir) {
  if (CreateDirectoryW(dir, NULL)) return 1;
  return GetLastError() == ERROR_ALREADY_EXISTS;
}

int WINAPI WinMain(HINSTANCE hi, HINSTANCE hp, LPSTR cmd, int show) {
  (void)hi;
  (void)hp;
  (void)cmd;
  (void)show;

  BYTE magic[MAGIC_LEN];
  fill_magic(magic);

  BYTE *self = NULL;
  DWORD self_len = 0;
  if (!read_self(&self, &self_len)) return die(L"无法读取自身文件");
  if (self_len < FOOTER_LEN + 8) {
    free(self);
    return die(L"文件过小，不是打包后的 yoyo-gate.exe");
  }

  const BYTE *footer_magic = self + self_len - FOOTER_LEN;
  DWORD pe_size = read_u32_le(self + self_len - 4);
  if (memcmp(footer_magic, magic, MAGIC_LEN) != 0) {
    free(self);
    return die(L"未找到打包标记（请使用 pack.py 生成的 yoyo-gate.exe）");
  }
  if (pe_size < 64 || pe_size >= self_len - FOOTER_LEN) {
    free(self);
    return die(L"打包标记损坏：pe_size");
  }

  DWORD p = pe_size;
  if (p + 4 > self_len - FOOTER_LEN) {
    free(self);
    return die(L"payload 损坏：env 长度");
  }
  DWORD env_len = read_u32_le(self + p);
  p += 4;
  if (env_len > self_len || p + env_len + 4 > self_len - FOOTER_LEN) {
    free(self);
    return die(L"payload 损坏：env 数据");
  }
  const BYTE *env_data = self + p;
  p += env_len;
  DWORD exe_len = read_u32_le(self + p);
  p += 4;
  if (exe_len > self_len || p + exe_len != self_len - FOOTER_LEN) {
    free(self);
    return die(L"payload 损坏：exe 数据");
  }
  const BYTE *exe_data = self + p;

  wchar_t temp[MAX_PATH];
  if (!GetTempPathW(MAX_PATH, temp)) {
    free(self);
    return die_le(L"无法获取临时目录", GetLastError());
  }
  /* 每次独立目录，避免多人/多次运行共用 yoyo-gate-run 时被杀软或旧进程锁文件 */
  wchar_t dir[MAX_PATH];
  wsprintfW(dir, L"%syoyo-gate-run-%lu", temp, (unsigned long)GetCurrentProcessId());
  if (!ensure_dir(dir)) {
    DWORD err = GetLastError();
    free(self);
    return die_le(L"无法创建运行目录", err);
  }

  wchar_t env_path[MAX_PATH], exe_path[MAX_PATH];
  wsprintfW(env_path, L"%s\\.env", dir);
  wsprintfW(exe_path, L"%s\\yoyo-gate-inner.exe", dir);
  DeleteFileW(env_path);
  DeleteFileW(exe_path);
  if (!write_file(env_path, env_data, env_len)) {
    DWORD err = GetLastError();
    free(self);
    return die_le(L"写出内嵌 .env 失败（可换目录或以管理员运行）", err);
  }
  if (!write_file(exe_path, exe_data, exe_len)) {
    DWORD err = GetLastError();
    free(self);
    return die_le(L"写出内嵌 exe 失败（杀软拦截或磁盘权限不足）", err);
  }
  free(self);

  STARTUPINFOW si;
  PROCESS_INFORMATION pi;
  ZeroMemory(&si, sizeof(si));
  si.cb = sizeof(si);
  ZeroMemory(&pi, sizeof(pi));
  wchar_t cmd_line[MAX_PATH + 32];
  wsprintfW(cmd_line, L"\"%s\"", exe_path);
  if (!CreateProcessW(exe_path, cmd_line, NULL, NULL, FALSE, 0, NULL, dir, &si, &pi)) {
    return die(L"启动 yoyo-gate-inner.exe 失败");
  }
  WaitForSingleObject(pi.hProcess, INFINITE);
  DWORD code = 0;
  GetExitCodeProcess(pi.hProcess, &code);
  CloseHandle(pi.hProcess);
  CloseHandle(pi.hThread);
  return (int)code;
}
