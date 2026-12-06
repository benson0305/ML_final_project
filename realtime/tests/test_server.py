import asyncio
import contextlib
import json
import tempfile
import unittest
from pathlib import Path

from websockets.asyncio.client import connect
from websockets.exceptions import InvalidStatus

from realtime import server
from realtime.protocol import now_ms
from realtime.sources import ScriptedSource


class ServerTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.log_path = Path(self.tmp.name) / "log.jsonl"

    async def asyncTearDown(self):
        self.tmp.cleanup()

    async def start(self, source):
        ready = asyncio.get_running_loop().create_future()
        task = asyncio.create_task(server.run(source, port=0, log_path=self.log_path, ready=ready))
        port = await asyncio.wait_for(ready, 5)
        return task, f"ws://127.0.0.1:{port}"

    async def stop(self, task):
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task

    async def recv_type(self, ws, kind):
        while True:
            msg = json.loads(await asyncio.wait_for(ws.recv(), 5))
            if msg["type"] == kind:
                return msg

    def log(self):
        return [json.loads(line) for line in self.log_path.read_text(encoding="utf-8").splitlines()]

    async def test_broadcast_ping_and_ack(self):
        task, url = await self.start(ScriptedSource("NEUTRAL*2,OPEN*2", fps=200))
        try:
            async with connect(url) as ws:
                hello = await self.recv_type(ws, "hello")
                self.assertEqual(hello["source"], "scripted")
                preds = [await self.recv_type(ws, "prediction") for _ in range(6)]
                seqs = [p["seq"] for p in preds]
                self.assertEqual(seqs, sorted(seqs))
                self.assertEqual(len(set(seqs)), 6)
                for p in preds:
                    self.assertLessEqual(p["t"]["capture"], p["t"]["sent"])

                t0 = now_ms()
                await ws.send(json.dumps({"type": "ping", "t0": t0}))
                pong = await self.recv_type(ws, "pong")
                self.assertEqual(pong["t0"], t0)
                self.assertGreaterEqual(pong["ts"], t0)

                await ws.send(json.dumps({"type": "ack", "seq": seqs[0], "recv": now_ms(), "applied": None,
                                          "frame": None, "action": None, "offset": 0.0, "rtt": 0.5}))
                await ws.send("garbage")
                # Messages are handled in order, so this pong means both were processed.
                await ws.send(json.dumps({"type": "ping", "t0": now_ms()}))
                await self.recv_type(ws, "pong")
        finally:
            await self.stop(task)

        events = [r["ev"] for r in self.log()]
        self.assertEqual(events[0], "meta")
        for ev in ["connect", "prediction", "ack", "bad_message", "disconnect"]:
            self.assertIn(ev, events)
        ack = next(r for r in self.log() if r["ev"] == "ack")
        self.assertEqual(ack["seq"], seqs[0])
        self.assertIn("server_recv", ack)

    async def test_rejects_foreign_browser_origin(self):
        task, url = await self.start(ScriptedSource("NEUTRAL", fps=50))
        try:
            with self.assertRaises(InvalidStatus):
                async with connect(url, origin="https://evil.example"):
                    pass
            async with connect(url, origin="http://localhost:5173") as ws:
                await self.recv_type(ws, "hello")
        finally:
            await self.stop(task)

    async def test_calibrate_request_reaches_source(self):
        class Source(ScriptedSource):
            calls = 0

            def request_calibration(self):
                Source.calls += 1

        task, url = await self.start(Source("NEUTRAL", fps=50))
        try:
            async with connect(url) as ws:
                await self.recv_type(ws, "hello")
                await ws.send('{"type":"calibrate"}')
                await ws.send(json.dumps({"type": "ping", "t0": now_ms()}))
                await self.recv_type(ws, "pong")
        finally:
            await self.stop(task)
        self.assertEqual(Source.calls, 1)
        self.assertIn("calibrate", [r["ev"] for r in self.log()])

    async def test_source_error_propagates(self):
        class Broken:
            name = "broken"

            def run(self, emit, stop):
                raise RuntimeError("camera unplugged")

        with self.assertRaisesRegex(RuntimeError, "camera unplugged"):
            await server.run(Broken(), port=0, log_path=self.log_path)

    async def test_duration_ends_run(self):
        hub = await asyncio.wait_for(
            server.run(ScriptedSource("NEUTRAL", fps=100), port=0, log_path=None, duration=0.2), 5)
        self.assertGreater(hub.seq, 5)


if __name__ == "__main__":
    unittest.main()
