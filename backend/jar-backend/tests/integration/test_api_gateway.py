import os

import boto3
import pytest
import requests

pytestmark = pytest.mark.skipif(
    not os.environ.get("AWS_SAM_STACK_NAME"),
    reason="Set AWS_SAM_STACK_NAME to run the deployed API integration test.",
)


class TestApiGateway:

    @pytest.fixture()
    def api_gateway_url(self):
        """Get the API Gateway URL from CloudFormation stack outputs."""
        stack_name = os.environ["AWS_SAM_STACK_NAME"]

        client = boto3.client("cloudformation")

        try:
            response = client.describe_stacks(StackName=stack_name)
        except Exception as e:
            raise Exception(
                f"Cannot find stack {stack_name} \n" f'Please make sure a stack with the name "{stack_name}" exists'
            ) from e

        stacks = response["Stacks"]
        stack_outputs = stacks[0]["Outputs"]
        api_outputs = [output for output in stack_outputs if output["OutputKey"] == "JarApiUrl"]

        if not api_outputs:
            raise KeyError(f"JarApiUrl not found in stack {stack_name}")

        return api_outputs[0]["OutputValue"]

    def test_api_gateway(self, api_gateway_url):
        """ Call the API Gateway endpoint and check the response """
        response = requests.get(f"{api_gateway_url.rstrip('/')}/health", timeout=10)

        assert response.status_code == 200
        assert response.json() == {
            "status": "ok",
            "service": "guess-who-it-is-api",
        }

    def test_protected_route_rejects_missing_token(self, api_gateway_url):
        response = requests.get(
            f"{api_gateway_url.rstrip('/')}/jars/not-a-real-jar",
            timeout=10,
        )

        assert response.status_code in {401, 403}
