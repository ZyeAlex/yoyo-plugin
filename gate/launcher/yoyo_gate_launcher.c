/*
 * yoyo-gate SFX launcher (Windows)
 * Layout of final yoyo-gate.exe:
 *   [launcher PE][MAGIC 16B][u32 env_len LE][env bytes][u32 exe_len LE][exe bytes]
 */
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define MAGIC "YOYOGATEPACK001"
#define MAGIC_LEN 16

static int die(const char *msg) {
  MessageBoxA(NULL, msg, "yoyo-gate", MB_OK | MB_ICONERROR);
  return 1;
}

static int read_self(BYTE **out, DWORD *out_len) {
  wchar_t path[MAX_PATH];
  if (!GetModuleFileNameW(NULL, path, MAX_PATH)) return 0;
  HANDLE h = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
  if (h == INVALID_HANDLE_VALUE) return 0;
  DWORD size = GetFileSize(h, NULL);
  if (size == INVALID_FILE_SIZE || size < 64) { CloseHandle(h); return 0; }
  BYTE *buf = (BYTE *)malloc(size);
  if (!buf) { CloseHandle(h); return 0; }
  DWORD read = 0;
  if (!ReadFile(h, buf, size, &read, NULL) || read != size) { free(buf); CloseHandle(h); return 0; }
  CloseHandle(h);
  *out = buf; *out_len = size; return 1;
}

static int find_magic(const BYTE *buf, DWORD len, DWORD *pos) {
  if (len < MAGIC_LEN + 8) return 0;
  for (DWORD i = len - MAGIC_LEN;; i--) {
    if (memcmp(buf + i, MAGIC, MAGIC_LEN) == 0) { *pos = i; return 1; }
    if (i == 0) break;
  }
  return 0;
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
  (void)hi; (void)hp; (void)cmd; (void)show;
  BYTE *self = NULL; DWORD self_len = 0;
  if (!read_self(&self, &self_len)) return die("无法读取自身文件");
  DWORD magic_pos = 0;
  if (!find_magic(self, self_len, &magic_pos)) { free(self); return die("未找到内嵌 payload（请使用 pack 脚本生成的 yoyo-gate.exe）"); }
  DWORD p = magic_pos + MAGIC_LEN;
  if (p + 4 > self_len) { free(self); return die("payload 损坏：env 长度"); }
  DWORD env_len = (DWORD)self[p] | ((DWORD)self[p + 1] << 8) | ((DWORD)self[p + 2] << 16) | ((DWORD)self[p + 3] << 24);
  p += 4;
  if (p + env_len + 4 > self_len) { free(self); return die("payload 损坏：env 数据"); }
  const BYTE *env_data = self + p; p += env_len;
  DWORD exe_len = (DWORD)self[p] | ((DWORD)self[p + 1] << 8) | ((DWORD)self[p + 2] << 16) | ((DWORD)self[p + 3] << 24);
  p += 4;
  if (p + exe_len > self_len) { free(self); return die("payload 损坏：exe 数据"); }
  const BYTE *exe_data = self + p;

  wchar_t temp[MAX_PATH];
  if (!GetTempPathW(MAX_PATH, temp)) { free(self); return die("无法获取临时目录"); }
  wchar_t dir[MAX_PATH];
  _snwprintf(dir, MAX_PATH, L"%syoyo-gate-run", temp);
  if (!ensure_dir(dir)) { free(self); return die("无法创建运行目录"); }

  wchar_t env_path[MAX_PATH], exe_path[MAX_PATH];
  _snwprintf(env_path, MAX_PATH, L"%s\\.env", dir);
  _snwprintf(exe_path, MAX_PATH, L"%s\\yoyo-gate-inner.exe", dir);
  if (!write_file(env_path, env_data, env_len) || !write_file(exe_path, exe_data, exe_len)) {
    free(self); return die("写出内嵌文件失败");
  }
  free(self);

  STARTUPINFOW si; PROCESS_INFORMATION pi;
  ZeroMemory(&si, sizeof(si)); si.cb = sizeof(si); ZeroMemory(&pi, sizeof(pi));
  wchar_t cmd_line[MAX_PATH + 32];
  _snwprintf(cmd_line, MAX_PATH + 32, L"\"%s\"", exe_path);
  if (!CreateProcessW(exe_path, cmd_line, NULL, NULL, FALSE, 0, NULL, dir, &si, &pi)) {
    return die("启动 yoyo-gate-inner.exe 失败");
  }
  WaitForSingleObject(pi.hProcess, INFINITE);
  DWORD code = 0; GetExitCodeProcess(pi.hProcess, &code);
  CloseHandle(pi.hProcess); CloseHandle(pi.hThread);
  return (int)code;
}
