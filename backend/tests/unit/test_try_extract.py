"""The command for one real extraction on a fictional sample (task 7). Only the paths that do not
reach the model run here.
"""

import pytest

from app.ai.try_extract import main
from app.config import get_settings

SAMPLE = "../docs/samples/プロダクト定例_2026-09-22.txt"


@pytest.fixture(autouse=True)
def no_api_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "")
    get_settings.cache_clear()


def test_without_a_key_it_reports_and_stops(capsys: pytest.CaptureFixture[str]) -> None:
    assert main([SAMPLE, "2026-09-22"]) == 2
    assert "ANTHROPIC_API_KEY" in capsys.readouterr().err


def test_only_files_under_docs_samples_are_accepted(
    tmp_path_factory: pytest.TempPathFactory, capsys: pytest.CaptureFixture[str]
) -> None:
    # Real minutes must never be sent (02 §6 #5, N-08); the samples are fictional.
    other = tmp_path_factory.mktemp("minutes") / "real.txt"
    other.write_text("本物の議事録", encoding="utf-8")
    assert main([str(other), "2026-09-22"]) == 2
    assert "docs/samples" in capsys.readouterr().err


def test_the_date_must_be_iso(capsys: pytest.CaptureFixture[str]) -> None:
    with pytest.raises(SystemExit):
        main([SAMPLE, "9/22"])
