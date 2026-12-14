"""Comprobaciones sin credenciales ni llamadas a AWS."""
import ast
import json
import re
import sys
from pathlib import Path

import yaml


def load(path):
    return yaml.safe_load(Path(path).read_text(encoding="utf8"))


def templates():
    manifest = load("infrastructure/serverless.yml")
    template = {}
    for part in manifest["resources"]:
        if isinstance(part, str):
            part = load(Path("infrastructure") / part.split("./")[1].split(")")[0])
        for key, value in part.items():
            assert not set(template.get(key, {})).intersection(value)
            template.setdefault(key, {}).update(value)
    yield "infra", template
    for path in Path("services").glob("*/serverless.yml"):
        yield path.parent.name, load(path)["resources"]


def fixture(template, mode):
    values = dict(AWS_MODE=mode, WEB_ENABLED="yes", TLS="yes", FRONTEND_INSTANCES="2",
                  FRONTEND_INSTANCE_TYPE="t3.micro", SEARCH_INSTANCE_TYPE="t3.medium",
                  CERTIFICATE_ARN="arn:aws:acm:us-east-1:111122223333:certificate/ab123456-1234-1234-1234-ab1234567890")
    raw = json.dumps(template).replace("${aws:region}", "us-east-1").replace("${aws:accountId}", "111122223333")
    raw = raw.replace("${sls:stage}", "dev").replace("${self:service}", "service")
    return re.sub(r"\$\{env:(\w+)[^}]*\}", lambda m: values.get(m[1], "demo"), raw)


def check():
    exports, imports, endpoints = set(), set(), set()
    count = tables = consumers = 0
    for path in Path("services").glob("*/serverless.yml"):
        cfg = load(path)
        root = path.parent
        for mode in ("academy", "standard"):
            assert "role" in load(root / f"iam-{mode}.yml")
        resources = cfg["resources"]
        for obj in resources["Resources"].values():
            tables += obj["Type"] == "AWS::DynamoDB::Table"
        for out in resources.get("Outputs", {}).values():
            exports.add(out["Export"]["Name"].replace("${self:service}", cfg["service"]))
        documented = set()
        for fn in cfg["functions"].values():
            count += 1
            file, name = fn["handler"].rsplit(".", 1)
            if file.startswith("handlers."):
                python = root / (file.replace(".", "/") + ".py")
                tree = ast.parse(python.read_text(encoding="utf8"))
                assert name in {getattr(n,"name",None) for n in tree.body} | {
                    n.id for n in ast.walk(tree) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store)}
            else:
                js = Path("services") / (file + ".js")
                assert "exports." + name + " =" in js.read_text(encoding="utf8"), file
            for event in fn["events"]:
                if "stream" in event:
                    consumers += 1
                    imports.add(event["stream"]["arn"]["Fn::ImportValue"])
                else:
                    http = event["http"]
                    if not http["path"].startswith("/doc"):
                        documented.add((http["path"],http["method"]))
        if documented:
            spec = json.loads((root / "openapi.json").read_text(encoding="utf8"))
            assert documented == {(path,m) for path,obj in spec["paths"].items() for m in obj}
            endpoints.update(documented)
    assert (count, tables, len(endpoints), consumers) == (32,6,24,3)
    assert exports == imports and len(exports) == 3
    purchase = load("services/purchases/iam-standard.yml")
    assert any("dynamodb:UpdateItem" in rule["Action"] and
               any(resource.endswith("-t_horario") for resource in rule["Resource"])
               for rule in purchase["role"]["statements"])
    for config in Path("services").glob("*/serverless.yml"):
        assert load(config)["provider"]["stackTags"]["Project"] == "cloud-learning-aws"
    print("OK: 32 handlers, 6 tablas, 24 operaciones OpenAPI y 3 streams enlazados")
    if "--lint" in sys.argv:
        import cfnlint
        errors = 0
        for name, template in templates():
            for mode in (["academy","standard"] if name == "infra" else ["standard"]):
                issues = cfnlint.lint(fixture(template, mode), regions=["us-east-1"])
                for issue in issues:
                    print(name, mode, issue.rule.id, issue.message)
                    errors += int(issue.rule.id.startswith("E"))
        assert not errors, errors
        print("CloudFormation · sin errores de esquema")


if __name__ == "__main__":
    check()
