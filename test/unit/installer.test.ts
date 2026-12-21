import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { buildPiArguments, buildWindowsShimCommandLine, PACKAGE_VERSION, parseArguments, runCli } from "../../install.mjs";

const installerPath = fileURLToPath(new URL("../../install.mjs", import.meta.url));

type SpawnOptions = { shell?: boolean; stdio?: unknown };
type SpawnCall = [command: string, args: string[], options: SpawnOptions];

function recordingSpawn(calls: SpawnCall[], result: object = { status: 0 }) {
	return (command: string, args: string[], options: SpawnOptions) => {
		calls.push([command, args, options]);
		return result as never;
	};
}

function captureErrors(t: TestContext): () => string[] {
	const errorMock = t.mock.method(console, "error", () => {});
	return () => errorMock.mock.calls.map((call) => String(call.arguments[0]));
}

function makeTempDir(t: TestContext, name = ""): string {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "weasley-installer-"));
	t.after(() => fs.rmSync(root, { recursive: true, force: true }));
	const dir = path.join(root, name);
	fs.mkdirSync(dir, { recursive: true });
	return dir;
}

// A stand-in for npm's pi.cmd shim: it forwards %* to a script that records argv.
function writeRecordingShim(binDir: string): void {
	fs.writeFileSync(path.join(binDir, "record-argv.cjs"), 'require("node:fs").writeFileSync(process.env.ARGV_OUT, JSON.stringify(process.argv.slice(2)));\n');
	fs.writeFileSync(path.join(binDir, "pi.cmd"), `@"${process.execPath}" "%~dp0record-argv.cjs" %*\r\n`);
}

// Start install.mjs as its own process, the way npx and npm's bin links do.
function runInstallerProcess(scriptPath: string, args: string[], env: NodeJS.ProcessEnv = process.env) {
	return spawnSync(process.execPath, [scriptPath, ...args], { encoding: "utf8", env, timeout: 30_000 });
}

// A copy of the environment with PATH replaced. Windows variable names are
// case-insensitive, so every spelling of PATH is dropped first.
function envWithPath(searchPath: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
	const env: NodeJS.ProcessEnv = {};
	for (const [key, value] of Object.entries(process.env)) {
		if (key.toUpperCase() !== "PATH") env[key] = value;
	}
	return { ...env, PATH: searchPath, ...extra };
}

// The shim path as it appears, caret-escaped once, at the start of the cmd.exe command line.
function escapeCmdPath(shimPath: string): string {
	return shimPath.replace(/([()\][%!^"`<>&|;,= *?])/g, "^$1");
}

const windowsOnly = process.platform !== "win32" ? "cmd.exe shim behaviour is Windows-only" : undefined;
const posixOnly = process.platform === "win32" ? "npm bin symlinks and shell-script executables are POSIX-only" : undefined;

describe("Weasley Subagents installer", () => {
	it("pins installation to the released package version", () => {
		assert.deepEqual(buildPiArguments(parseArguments([])), ["install", `npm:weasley-subagents@${PACKAGE_VERSION}`]);
	});

	it("delegates removal to Pi without deleting user paths", () => {
		const calls: unknown[][] = [];
		const status = runCli({
			argv: ["--remove", "--project"],
			platform: "linux",
			spawn(command, args, options) {
				calls.push([command, args, options]);
				return { status: 0 } as never;
			},
		});
		assert.equal(status, 0);
		assert.deepEqual(calls[0]?.[0], "pi");
		assert.deepEqual(calls[0]?.[1], ["remove", "npm:weasley-subagents", "-l"]);
		assert.equal((calls[0]?.[2] as { shell?: boolean }).shell, false);
	});

	it("rejects unknown options before spawning", () => {
		assert.throws(() => parseArguments(["--delete-anything"]), /Unknown option/);
	});

	it("runs the CLI when install.mjs is started directly", () => {
		const result = runInstallerProcess(installerPath, ["--version"]);
		assert.equal(result.status, 0, result.stderr);
		assert.equal(result.stdout.trim(), PACKAGE_VERSION);
	});

	it("runs the CLI when started through an npm-style bin symlink", { skip: posixOnly }, (t) => {
		const binDir = makeTempDir(t, path.join("node_modules", ".bin"));
		const link = path.join(binDir, "weasley-subagents");
		fs.symlinkSync(installerPath, link);
		const result = runInstallerProcess(link, ["--help"]);
		assert.equal(result.status, 0, result.stderr);
		assert.match(result.stdout, new RegExp(`^Weasley Subagents ${PACKAGE_VERSION.replaceAll(".", "\\.")}\\n`));
	});

	it("reports a missing Pi from the command line instead of exiting silently", (t) => {
		const result = runInstallerProcess(installerPath, [], envWithPath(makeTempDir(t)));
		assert.equal(result.status, 1, result.stdout);
		assert.match(result.stderr, /Pi was not found on PATH/);
	});

	it("passes the pinned arguments to the pi executable on PATH from the command line", { skip: posixOnly }, (t) => {
		const binDir = makeTempDir(t, "bin");
		const argvOut = path.join(binDir, "argv.txt");
		fs.writeFileSync(path.join(binDir, "pi"), '#!/bin/sh\nprintf \'%s\\n\' "$@" > "$ARGV_OUT"\n', { mode: 0o755 });
		const result = runInstallerProcess(installerPath, ["--project"], envWithPath(binDir, { ARGV_OUT: argvOut }));
		assert.equal(result.status, 0, result.stderr);
		assert.deepEqual(fs.readFileSync(argvOut, "utf8").split("\n").filter(Boolean), ["install", `npm:weasley-subagents@${PACKAGE_VERSION}`, "-l"]);
	});

	it("runs the Windows pi.cmd shim from PATH through the shell with quoted arguments", (t) => {
		const binDir = makeTempDir(t, "bin");
		fs.writeFileSync(path.join(binDir, "pi.cmd"), "@exit /b 0\r\n");
		const calls: SpawnCall[] = [];
		const status = runCli({ argv: ["--project"], platform: "win32", env: { PATH: `${makeTempDir(t)};${binDir}` }, spawn: recordingSpawn(calls) });
		assert.equal(status, 0);
		assert.equal(calls.length, 1);
		const [command, args, options] = calls[0]!;
		// Node rejects .cmd files without a shell (EINVAL), so a shell is required here.
		assert.equal(options.shell, true);
		assert.deepEqual(args, []);
		const shimPath = escapeCmdPath(path.join(binDir, "pi.cmd"));
		assert.equal(command, `${shimPath} ^^^"install^^^" ^^^"npm:weasley-subagents@${PACKAGE_VERSION}^^^" ^^^"-l^^^"`);
	});

	it("starts a pi.exe on PATH directly on Windows when there is no pi.cmd shim", (t) => {
		const exeDir = makeTempDir(t, "exe");
		fs.writeFileSync(path.join(exeDir, "pi.exe"), "");
		const calls: SpawnCall[] = [];
		const status = runCli({ argv: ["--project"], platform: "win32", env: { Path: `${makeTempDir(t)};${exeDir}` }, spawn: recordingSpawn(calls) });
		assert.equal(status, 0);
		// An .exe needs no shell, so Node quotes each argument itself.
		assert.deepEqual(calls, [[path.join(exeDir, "pi.exe"), ["install", `npm:weasley-subagents@${PACKAGE_VERSION}`, "-l"], { stdio: "inherit", shell: false }]]);
	});

	it("uses the first Pi on PATH on Windows, trying pi.exe before pi.cmd in each directory", (t) => {
		const cmdDir = makeTempDir(t, "cmd");
		fs.writeFileSync(path.join(cmdDir, "pi.cmd"), "@exit /b 0\r\n");
		const bothDir = makeTempDir(t, "both");
		fs.writeFileSync(path.join(bothDir, "pi.cmd"), "@exit /b 0\r\n");
		fs.writeFileSync(path.join(bothDir, "pi.exe"), "");

		const cmdFirst: SpawnCall[] = [];
		runCli({ argv: [], platform: "win32", env: { PATH: `${cmdDir};${bothDir}` }, spawn: recordingSpawn(cmdFirst) });
		assert.equal(cmdFirst[0]?.[2].shell, true);
		assert.ok(cmdFirst[0]?.[0].startsWith(`${escapeCmdPath(path.join(cmdDir, "pi.cmd"))} `), cmdFirst[0]?.[0]);

		const sameDir: SpawnCall[] = [];
		runCli({ argv: [], platform: "win32", env: { PATH: bothDir }, spawn: recordingSpawn(sameDir) });
		assert.equal(sameDir[0]?.[0], path.join(bothDir, "pi.exe"));
		assert.equal(sameDir[0]?.[2].shell, false);
	});

	it("reports a missing Pi on Windows without spawning", (t) => {
		const errors = captureErrors(t);
		const calls: SpawnCall[] = [];
		const status = runCli({ argv: [], platform: "win32", env: { PATH: makeTempDir(t) }, spawn: recordingSpawn(calls) });
		assert.equal(status, 1);
		assert.equal(calls.length, 0);
		assert.match(errors().join("\n"), /Pi was not found on PATH/);
	});

	it("distinguishes a missing Pi from other launch failures", (t) => {
		const errors = captureErrors(t);
		const failWith = (code: string) => recordingSpawn([], { status: null, error: Object.assign(new Error(`spawnSync pi ${code}`), { code }) });

		assert.equal(runCli({ argv: [], platform: "linux", spawn: failWith("ENOENT") }), 1);
		assert.match(errors().at(-1) ?? "", /Pi was not found on PATH/);

		assert.equal(runCli({ argv: [], platform: "linux", spawn: failWith("EACCES") }), 1);
		const lastError = errors().at(-1) ?? "";
		assert.match(lastError, /Could not run Pi \(spawnSync pi EACCES\)/);
		assert.doesNotMatch(lastError, /not found|Install/);
	});

	it("delivers the pinned arguments through a real pi.cmd shim", { skip: windowsOnly }, (t) => {
		const binDir = makeTempDir(t, "pi bin & (x86)");
		writeRecordingShim(binDir);
		const argvOut = path.join(binDir, "argv.json");
		const env = { ...process.env, PATH: `${binDir};${process.env.PATH ?? ""}`, ARGV_OUT: argvOut };
		const status = runCli({
			argv: ["--project"],
			platform: "win32",
			env,
			spawn: (command: string, args: string[], options: SpawnOptions) => spawnSync(command, args, { ...options, stdio: "pipe", env }) as never,
		});
		assert.equal(status, 0);
		assert.deepEqual(JSON.parse(fs.readFileSync(argvOut, "utf8")), ["install", `npm:weasley-subagents@${PACKAGE_VERSION}`, "-l"]);
	});

	it("keeps cmd.exe metacharacters in shim arguments literal", { skip: windowsOnly }, (t) => {
		const binDir = makeTempDir(t, "bin");
		writeRecordingShim(binDir);
		const argvOut = path.join(binDir, "argv.json");
		const marker = path.join(binDir, "injected.txt");
		const args = ["two words", `x&echo injected>"${marker}"`, "50%", "%PATH%", '"quoted"', "back\\slash\\", 'tail\\"q', "caret^", "bang!", "(paren)", "<lt>", "pipe|x", "a,b;c=d", "star*?", "", "`tick`", "[br]"];
		const result = spawnSync(buildWindowsShimCommandLine(path.join(binDir, "pi.cmd"), args), [], {
			shell: true,
			stdio: "pipe",
			encoding: "utf8",
			env: { ...process.env, ARGV_OUT: argvOut },
		});
		assert.equal(result.status, 0, result.stderr);
		assert.deepEqual(JSON.parse(fs.readFileSync(argvOut, "utf8")), args);
		assert.equal(fs.existsSync(marker), false);
	});
});
