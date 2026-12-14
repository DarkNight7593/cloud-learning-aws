"""Comprobaciones sin credenciales ni llamadas a AWS."""
import ast
import json
import re
import sys
from pathlib import Path

import yaml


# Lee un manifiesto YAML y devuelve su configuración.
def load(path):
    return yaml.safe_load(Path(path).read_text(encoding="utf8"))


# Combina los recursos de infraestructura y recorre las plantillas de cada servicio.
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


# Sustituye las variables de Serverless por valores de prueba sin consultar AWS.
def fixture(template):
    lines = Path(".env.example").read_text(encoding="utf8").splitlines()
    values = dict(line.split("=", 1) for line in lines if line and not line.startswith("#"))
    values.update(WEB_ENABLED="yes", DEPLOY_REPO="example/cloud-learning-aws")
    raw = json.dumps(template).replace("${aws:region}", "us-east-1").replace("${aws:accountId}", "111122223333")
    raw = raw.replace("${sls:stage}", "dev").replace("${self:service}", "service")
    return re.sub(r"\$\{env:(\w+)[^}]*\}", lambda m: values.get(m[1], "demo"), raw)


# Comprueba que la función declarada en Serverless exista en Python o Node.js.
def check_handler(root, handler):
    module, name = handler.rsplit(".", 1)
    if not module.startswith("handlers."):
        js = Path("services") / (module + ".js")
        assert "exports." + name + " =" in js.read_text(encoding="utf8"), handler
        return

    python = root / (module.replace(".", "/") + ".py")
    tree = ast.parse(python.read_text(encoding="utf8"))
    # Lambda_Doc se asigna directamente y los demás handlers se definen con def.
    names = {getattr(node, "name", None) for node in tree.body}
    names.update(node.id for node in ast.walk(tree) if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Store))
    assert name in names, handler


# Contrasta las rutas con OpenAPI y recoge las referencias a los streams.
def check_routes(root, functions):
    routes = set()
    streams = []
    for fn in functions.values():
        check_handler(root, fn["handler"])
        for event in fn["events"]:
            if "stream" in event:
                streams.append(event["stream"]["arn"]["Fn::ImportValue"])
                continue
            http = event["http"]
            if not http["path"].startswith("/doc"):
                routes.add((http["path"], http["method"]))
    if routes:
        spec = json.loads((root / "openapi.json").read_text(encoding="utf8"))
        documented = {(path, method) for path, methods in spec["paths"].items() for method in methods}
        assert routes == documented, (root.name, routes ^ documented)
    return routes, streams


# Comprueba que compras pueda actualizar las plazas de los horarios.
def check_permissions():
    purchase = load("services/purchases/iam.yml")
    for rule in purchase["role"]["statements"]:
        if "dynamodb:UpdateItem" in rule["Action"]:
            if any(resource.endswith("-t_horario") for resource in rule["Resource"]):
                return
    raise AssertionError("Falta el permiso UpdateItem sobre horarios")


# Comprueba que las tres definiciones de EC2 utilicen el perfil creado por la pila.
def check_instance_profile():
    iam = load("infrastructure/iam.yml")["Resources"]
    assert "Condition" not in iam["MachineRole"]
    assert "Condition" not in iam["MachineProfile"]
    assert iam["MachineProfile"]["Properties"]["Roles"] == [{"Ref": "MachineRole"}]
    instances = load("infrastructure/compute.yml")["Resources"]
    for name in ("Search", "FrontA", "FrontB"):
        assert instances[name]["Properties"]["IamInstanceProfile"] == {"Ref": "MachineProfile"}, name
    assert instances["FrontB"]["Condition"] == "SecondWeb"
    balancer = load("infrastructure/load-balancer.yml")["Resources"]
    listeners = [r["Properties"] for r in balancer.values() if r["Type"].endswith("::Listener")]
    assert [(r["Protocol"], r["Port"]) for r in listeners] == [("HTTP", 80)]
    assert listeners[0]["DefaultActions"] == [{"Type": "forward", "TargetGroupArn": {"Ref": "Pool"}}]
    pool = balancer["Pool"]
    targets = pool["Properties"]["Targets"]
    assert targets[0]["Id"] == {"Ref": "FrontA"}
    assert targets[1]["Fn::If"][:2] == ["SecondWeb", {"Id": {"Ref": "FrontB"}}]


# Verifica que las instancias de prueba usen una imagen compatible y créditos limitados.
def check_compute(template):
    assert "FRONTEND_INSTANCES=2" in Path(".env.example").read_text().splitlines()
    image = template["Parameters"]["UbuntuImage"]["Default"]
    assert "/arm64/" in image
    resources = json.loads(fixture(template))["Resources"]
    for name, size in (("Search", "t4g.small"), ("FrontA", "t4g.micro"), ("FrontB", "t4g.micro")):
        instance = resources[name]["Properties"]
        assert instance["ImageId"] == {"Ref": "UbuntuImage"}, name
        assert instance["InstanceType"] == size, name
        assert instance["CreditSpecification"]["CPUCredits"] == "standard", name


# Valida los contratos, los recursos y las referencias entre servicios.
def check():
    exports, imports, endpoints = set(), set(), set()
    apis = set()
    count = tables = consumers = 0
    for path in Path("services").glob("*/serverless.yml"):
        cfg = load(path)
        assert cfg["provider"]["stackTags"]["Project"] == "cloud-learning-aws", path
        assert cfg["provider"]["iam"] == "${file(./iam.yml)}", path
        assert load(path.parent / "iam.yml")["role"]["statements"], path

        resources = cfg["resources"]
        for obj in resources["Resources"].values():
            if obj["Type"] in ("AWS::DynamoDB::Table", "AWS::S3::Bucket"):
                assert obj["DeletionPolicy"] == "Delete", path
        tables += sum(obj["Type"] == "AWS::DynamoDB::Table" for obj in resources["Resources"].values())
        for out in resources.get("Outputs", {}).values():
            exports.add(out["Export"]["Name"].replace("${self:service}", cfg["service"]))

        routes, streams = check_routes(path.parent, cfg["functions"])
        if routes:
            assert "restApiId" not in cfg["provider"].get("apiGateway", {}), path
            apis.add(cfg["service"])
        endpoints.update(routes)
        imports.update(streams)
        count += len(cfg["functions"])
        consumers += len(streams)

    assert apis == {"api-usuario", "api-org", "api-horario", "api-curso", "api-compras"}, apis
    totals = count, tables, len(endpoints), consumers
    assert totals == (32, 6, 24, 3), totals
    assert exports == imports and len(exports) == 3, (exports, imports)
    check_permissions()
    print("OK: 5 API REST, 32 handlers, 6 tablas, 24 operaciones OpenAPI y 3 streams enlazados")


# Comprueba el esquema de CloudFormation en las plantillas con datos de prueba.
def lint_templates():
    import cfnlint

    # Las plantillas de EC2 solo están disponibles al validar el repositorio completo.
    check_instance_profile()
    errors = 0
    for name, template in templates():
        if name == "infra":
            check_compute(template)
        issues = cfnlint.lint(fixture(template), regions=["us-east-1"])
        for issue in issues:
            print(name, issue.rule.id, issue.message)
            errors += int(issue.rule.id.startswith("E"))
    assert not errors, errors
    print("CloudFormation · sin errores de esquema")


if __name__ == "__main__":
    check()
    if "--lint" in sys.argv:
        lint_templates()
